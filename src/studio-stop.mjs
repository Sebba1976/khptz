import {existsSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {atomicJson} from './machine-settings.mjs';

// Per Windows user, separate from shared camera/security settings. Explicit app
// launches (including Windows sign-in startup) resume automatic deck connection.
export function studioStopFile(directory=process.env.KH_STUDIO_DATA||join(process.env.LOCALAPPDATA||homedir(),'KH Studio')){return join(directory,'controller-stopped.json');}
export function markStudioStopped(directory){atomicJson(studioStopFile(directory),{stoppedAt:new Date().toISOString()});}
export function studioStopped(directory){return existsSync(studioStopFile(directory));}
export function resumeStudio(directory){const file=studioStopFile(directory);if(existsSync(file))unlinkSync(file);}
