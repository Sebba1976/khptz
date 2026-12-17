import {userInfo} from 'node:os';
import {createHash} from 'node:crypto';
export function serviceOwnerId(){return createHash('sha256').update(`${process.env.USERDOMAIN||''}\\${userInfo().username}`.toLowerCase()).digest('hex');}
export function checkServiceOwner(state,owner=serviceOwnerId()){
  if(state.ownerId&&state.ownerId!==owner)throw Error('KH Studio is running in another Windows user profile. Sign out that profile, then open KH Studio here.');
}
