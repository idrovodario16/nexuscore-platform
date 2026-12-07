import 'reflect-metadata';
import {Body,CanActivate,Controller,ExecutionContext,Get,Headers,HttpException,Inject,Module,Param,Patch,Post,Query,Res,UseGuards} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {Pool} from 'pg';import {z,ZodError} from 'zod';
import {OperationsService,RevisionConflict} from '../application/operations.js';
import {TransitionError} from '../domain/operation.js';import {PostgresOperations} from '../infrastructure/postgres.js';
import {WorkspaceController} from './workspace.js';
import {verifyDatabaseIsolation} from '../infrastructure/database-security.js';
import {IntegrationAccess,AccessDenied} from '../application/integration-access.js';
class AuthGuard implements CanActivate {
 constructor(@Inject(IntegrationAccess) private readonly access:IntegrationAccess){}
 canActivate(ctx:ExecutionContext){const req=ctx.switchToHttp().getRequest();try {this.access.authorize(req.headers.authorization,req.headers['x-organization-id'],['GET','HEAD'].includes(req.method)?'read':'write');} catch(e){if(e instanceof AccessDenied)throw new HttpException(e.message,e.status);throw e;}return true;}}
function integer(value:string|undefined){const n=Number(value??0);if(!Number.isSafeInteger(n)||n<0)throw new HttpException('Cursor u offset inválido',400);return n;}
async function handle<T>(work:()=>Promise<T>){try{return await work();}catch(e){if(e instanceof ZodError)throw new HttpException({message:'Entrada inválida',issues:e.issues},400);if(e instanceof TransitionError)throw new HttpException(e.message,409);if(e instanceof RevisionConflict)throw new HttpException(e.message,409);throw e;}}
@Controller('v1') @UseGuards(AuthGuard)
class OperationsController {
 constructor(@Inject(OperationsService) private readonly service:OperationsService){}
 @Get('operations') list(@Headers('x-organization-id') org:string,@Query('offset') offset?:string){return this.service.list(org,integer(offset));}
 @Post('operations') create(@Headers('x-organization-id') org:string,@Body() input:unknown){return handle(()=>this.service.create(org,input));}
 @Patch('operations/:id') update(@Headers('x-organization-id') org:string,@Param('id') id:string,@Body() input:unknown){if(!z.string().uuid().safeParse(id).success)throw new HttpException('UUID inválido',400);return handle(async()=>{const row=await this.service.update(org,id,input);if(!row)throw new HttpException('Operación no encontrada',404);return row;});}
 @Get('events') async events(@Headers('x-organization-id') org:string,@Query('after') after?:string){const cursor=integer(after);const items=await this.service.events(org,cursor);return {items:items.map(r=>r.event),next_cursor:items.length?String(items[items.length-1].sequence):String(cursor)};}
}
@Controller()
export class HealthController {
 constructor(@Inject(Pool) private readonly pool:Pool){}
 @Get('health')
 health(){return {status:'ok',service:'nexuscore',version:'0.1.0'};}
 @Get('ready')
 async ready(@Res({passthrough:true}) response:{setHeader(name:string,value:string):unknown}){
  response.setHeader('Cache-Control','no-store');
  try {await this.pool.query('SELECT 1');}
  catch {throw new HttpException('Database unavailable',503);}
  return {status:'ready',service:'nexuscore',version:'0.1.0'};
 }
}
export async function createApp(){
 const access=new IntegrationAccess(process.env);
 if(!process.env.DATABASE_URL)throw Error('DATABASE_URL requerida');
 const pool=new Pool({connectionString:process.env.DATABASE_URL});
 try {
  await pool.query('SELECT 1');
  if(process.env.REQUIRE_DATABASE_ISOLATION==='1')await verifyDatabaseIsolation(pool);
 } catch(error){await pool.end();throw error;}
 const operations = new PostgresOperations(pool);
 @Module({controllers:[HealthController,OperationsController,WorkspaceController],providers:[
  AuthGuard,{provide:IntegrationAccess,useValue:access},{provide:Pool,useValue:pool},{provide:PostgresOperations,useValue:operations},
  {provide:OperationsService,useValue:new OperationsService(operations)}
 ]}) class AppModule{}
 const app=await NestFactory.create(AppModule,{logger:process.env.NODE_ENV==='test'?false:['error','warn','log'],bodyParser:true});
 app.use(['/workspace-api','/v1'],(_req:unknown,res:{setHeader(name:string,value:string):void},next:()=>void)=>{
  res.setHeader('Cache-Control','no-store');
  next();
 });
 app.enableCors({origin:process.env.WEB_ORIGIN||'http://localhost:5173',allowedHeaders:['Content-Type','Authorization','X-Organization-ID']});
 return {app,pool};
}
