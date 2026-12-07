import {scryptSync} from 'node:crypto';

export const password='ficticia-para-validacion-de-login';
export const salt='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const digest=scryptSync(password,salt,64).toString('hex');
export const malformedPasswords=[
 ['missing separator','damaged-record'],
 ['empty digest',salt+':'],
 ['short digest',salt+':01'],
 ['non-hex digest',salt+':'+'z'.repeat(128)],
 ['odd length digest',salt+':'+'a'.repeat(127)],
 ['trailing non-hex text',salt+':'+digest+'zz'],
 ['extra separator',salt+':'+digest+':extra'],
 ['empty salt',':'+digest],
];
