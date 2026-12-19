import {writeFileSync} from 'node:fs';
import {unifiedProfile} from '../src/deck-profile.mjs';
if(!process.argv[2])throw Error('Provide the profile output path');writeFileSync(process.argv[2],unifiedProfile());
