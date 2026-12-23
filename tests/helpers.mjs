import { NAMES, ConfigStore } from '../src/config.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
export function temporaryStore(t) { const dir=mkdtempSync(join(tmpdir(),'kh-test-')); t.after(()=>rmSync(dir,{recursive:true,force:true})); return new ConfigStore(dir); }
export class FakeOBS {
  constructor() {
    this.calls=[];this.scenes=new Map();this.inputs=new Map();this.current=NAMES.camera;this.collection=NAMES.collection;this.collections=[NAMES.collection];
    this.virtual=false;this.streaming=false;this.recording=false;
    this.monitoring={};this.muted={};
    this.cameras=[{itemName:'PTZ USB Camera',itemValue:'usb-ptz',itemEnabled:true}];
    this.displays=[{itemName:'Screen 3',itemValue:'display3',itemEnabled:true},{itemName:'Screen 1',itemValue:'display1',itemEnabled:true},{itemName:'Screen 2',itemValue:'display2',itemEnabled:true}];
    this.nextId=1;
  }
  close() {}
  async call(type,data={}) {
    this.calls.push({type,...data});
    switch(type) {
      case 'GetVersion':return {obsVersion:'32.0.0'};
      case 'GetSceneCollectionList':return {currentSceneCollectionName:this.collection,sceneCollections:this.collections};
      case 'CreateSceneCollection':this.collections.push(data.sceneCollectionName);this.collection=data.sceneCollectionName;return {};
      case 'SetCurrentSceneCollection':this.collection=data.sceneCollectionName;return {};
      case 'GetStreamStatus':return {outputActive:this.streaming};
      case 'GetRecordStatus':return {outputActive:this.recording};
      case 'GetVirtualCamStatus':return {outputActive:this.virtual};
      case 'StartVirtualCam':this.virtual=true;return {};
      case 'GetCurrentProgramScene':return {currentProgramSceneName:this.current};
      case 'SetCurrentProgramScene':this.current=data.sceneName;return {};
      case 'GetSceneList':return {scenes:[...this.scenes.keys()].map(sceneName=>({sceneName}))};
      case 'CreateScene':if(this.scenes.has(data.sceneName))throw Error('Duplicate scene');this.scenes.set(data.sceneName,[]);return {};
      case 'GetInputList':return {inputs:[...this.inputs].map(([inputName,v])=>({inputName,inputKind:v.kind,unversionedInputKind:v.kind}))};
      case 'CreateInput':if(this.inputs.has(data.inputName))throw Error('Duplicate input');this.inputs.set(data.inputName,{kind:data.inputKind,settings:data.inputSettings});this.scenes.get(data.sceneName).push({sceneItemId:this.nextId++,sourceName:data.inputName});return {};
      case 'CreateSceneItem':this.scenes.get(data.sceneName).push({sceneItemId:this.nextId++,sourceName:data.sourceName});return {};
      case 'GetSceneItemList':return {sceneItems:this.scenes.get(data.sceneName)||[]};
      case 'GetSceneItemId':return {sceneItemId:(this.scenes.get(data.sceneName)||[]).find(x=>x.sourceName===data.sourceName)?.sceneItemId || 1};
      case 'GetInputPropertiesListPropertyItems':return {propertyItems:data.inputName===NAMES.usb?this.cameras:this.displays};
      case 'SetInputSettings':if(this.inputs.has(data.inputName))Object.assign(this.inputs.get(data.inputName).settings,data.inputSettings);return {};
      case 'GetInputSettings':return {inputSettings:this.inputs.get(data.inputName)?.settings||{}};
      case 'SetInputAudioMonitorType':this.monitoring[data.inputName]=data.monitorType;return {};
      case 'GetInputAudioMonitorType':return {monitorType:this.monitoring[data.inputName]||'OBS_MONITORING_TYPE_NONE'};
      case 'SetInputMute':this.muted[data.inputName]=data.inputMuted;return {};
      case 'GetInputMute':return {inputMuted:this.muted[data.inputName]||false};
      case 'GetVideoSettings':return {baseWidth:1920,baseHeight:1080};
      case 'GetSceneTransitionList':return {transitions:[{transitionName:'Localized fade',transitionKind:'fade_transition'},{transitionName:'Localized cut',transitionKind:'cut_transition'}]};
      case 'GetSourceScreenshot':return {imageData:PNG};
      case 'GetSpecialInputs':return {};
      case 'SetSceneSceneTransitionOverride':if(data.transitionName === '')throw Error('OBS requires null to clear an override');return {};
      default:return {};
    }
  }
}
