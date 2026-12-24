(() => {
  const host = window.ArxonLabRelay;
  if (location.origin !== 'https://localhost' || window.top !== window || !host) return;
  const BrowserSocket = window.WebSocket;
  const pending = new Map();
  host.onmessage = ({data}) => {
    const {id,op,value} = JSON.parse(data);
    pending.get(id)?.(op,value);
  };
  class Relay extends EventTarget {
    constructor(url) {
      super();
      this.url = url;
      this.readyState = 0;
      this.protocol = this.extensions = '';
      this.bufferedAmount = 0;
      const id = crypto.randomUUID().replaceAll('-','');
      const post = (op,value) => host.postMessage(JSON.stringify({id,op,value}));
      const fire = event => {
        this.dispatchEvent(event);
        this['on'+event.type]?.call(this,event);
      };
      let timer;
      const finish = (code,failed=false) => {
        if (this.readyState===3) return;
        clearTimeout(timer);
        pending.delete(id);
        this.readyState=3;
        if (failed) fire(new Event('error'));
        fire(new CloseEvent('close',{code,wasClean:code===1000}));
      };
      const socket = new BrowserSocket(url);
      let fallback=false;
      const retry = () => {
        if (fallback || this.readyState!==0) return;
        fallback=true;
        pending.set(id,(op,value)=>{
          if (op==='open') {
            clearTimeout(timer);
            this.readyState=1;
            fire(new Event('open'));
          } else if (op==='message') fire(new MessageEvent('message',{data:value}));
          else finish(op==='close'?Number(value):1006,op==='error');
        });
        timer=setTimeout(()=>{post('close');finish(1006,true)},20000);
        post('open',url);
      };
      socket.onopen=()=>{
        if (fallback || this.readyState!==0) return socket.close();
        this.readyState=1;
        fire(new Event('open'));
      };
      socket.onmessage=e=>{if (!fallback) fire(new MessageEvent('message',{data:e.data}))};
      socket.onerror=()=>{
        if (this.readyState===0) retry();
        else if (!fallback) fire(new Event('error'));
      };
      socket.onclose=e=>{
        if (!fallback && this.readyState===0 && e.code===1006) retry();
        else if (!fallback) finish(e.code);
      };
      this.send=data=>{
        if (this.readyState!==1) throw new DOMException('Socket unavailable','InvalidStateError');
        if (!fallback) return socket.send(data);
        if (typeof data!=='string' || JSON.stringify({id,op:'send',value:data}).length>2097152)
          throw new TypeError('Invalid relay frame');
        post('send',data);
      };
      this.close=(code=1000,reason='')=>{
        if (this.readyState>=2) return;
        this.readyState=2;
        if (!fallback) return socket.close(code,reason);
        post('close');
        pending.delete(id);
        clearTimeout(timer);
        queueMicrotask(()=>finish(code));
      };
    }
  }
  Object.assign(Relay.prototype,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});
  window.WebSocket = new Proxy(BrowserSocket,{
    construct(target,args,newTarget) {
      const url=String(args[0]);
      if (/^wss:\/\/relay\.walletconnect\.com\/?\?/.test(url) && (!args[1] || (Array.isArray(args[1]) && !args[1].length)))
        return new Relay(new URL(url).href);
      return Reflect.construct(target,args,newTarget);
    }
  });
})();
