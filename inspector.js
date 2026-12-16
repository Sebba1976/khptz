let socket,uuid,action,slot;
window.connectElgatoStreamDeckSocket=function(port,id,event,info,actionInfo){
 uuid=id;const data=JSON.parse(actionInfo);action=data.action;const c=data.payload?.coordinates;slot=c?`${c.column},${c.row}`:'';
 const layout=data.payload?.settings?.layout;if(['A','B'].includes(layout)){document.getElementById('page').value=layout;document.getElementById('page').disabled=true;}
 socket=new WebSocket(`ws://127.0.0.1:${port}`);socket.onopen=()=>socket.send(JSON.stringify({event,uuid}));
};
function open(edit){
 if(socket?.readyState!==1)return;
 socket.send(JSON.stringify({event:'sendToPlugin',action,context:uuid,payload:{command:'open',page:document.getElementById('page').value,...(edit?{slot}:{})}}));
 document.getElementById('status').textContent='Opening the local KH Studio dashboard…';
}
document.getElementById('edit').onclick=()=>open(true);document.getElementById('setup').onclick=()=>open(false);
