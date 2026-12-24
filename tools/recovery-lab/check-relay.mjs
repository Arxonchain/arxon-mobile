import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('relay/relay.js',import.meta.url),'utf8');
const frames=[];
const host={postMessage:s=>frames.push(JSON.parse(s))};
let last;
class Socket {
  constructor(url){ last=this; this.url=url }
  send(value){ this.sent=value }
  close(){ this.onclose({code:1000}) }
}
function build(origin) {
  const window={WebSocket:Socket,ArxonLabRelay:host};
  window.top=window;
  vm.runInNewContext(source,{window,location:{origin},crypto,EventTarget,Event,MessageEvent,
    CloseEvent,URL,DOMException,queueMicrotask,setTimeout,clearTimeout});
  return window.WebSocket;
}
assert.equal(build('https://app.arxonchain.org'),Socket);
const Ws=build('https://localhost');
const url='wss://relay.walletconnect.com?projectId=fixture';
assert.ok(new Ws('wss://relay.walletconnect.com.example.org/?x') instanceof Socket);
assert.ok(new Ws(url,['custom']) instanceof Socket);
let sock=new Ws(url);
last.onopen();
sock.send('normal');
assert.equal(last.sent,'normal');
sock.close();
assert.equal(frames.length,0);
sock=new Ws(url,[]);
let opened=0, received='', closed=0;
sock.onopen=()=>opened++;
sock.addEventListener('message',event=>{received=event.data});
sock.onclose=()=>closed++;
last.onerror();
last.onclose({code:1006});
assert.equal(frames.length,1);
const {id,op,value}=frames.shift();
assert.equal(op,'open');
assert.equal(value,new URL(url).href);
const answer=(op,value)=>host.onmessage({data:JSON.stringify({id,op,value})});
answer('open');
assert.equal(opened,1);
sock.send('request');
assert.equal(frames.shift().value,'request');
answer('message','response');
assert.equal(received,'response');
sock.close();
await Promise.resolve();
assert.equal(frames.shift().op,'close');
answer('message','late');
assert.equal(received,'response');
assert.equal(closed,1);
sock=new Ws(url);
last.onerror();
const retry=frames.shift();
let errors=0;
sock.onerror=()=>errors++;
host.onmessage({data:JSON.stringify({id:retry.id,op:'error'})});
assert.equal(errors,1);
assert.equal(sock.readyState,3);
sock=new Ws(url);
last.onerror();
sock.close();
await Promise.resolve();
assert.equal(sock.readyState,3);
assert.equal(frames.pop().op,'close');
console.log('PASS Lab A relay routing, browser success, retry, message delivery, error and cancellation');
