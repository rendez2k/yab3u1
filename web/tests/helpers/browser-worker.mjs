// Run the production browser worker in a real Node thread. Only the browser
// Worker/self interfaces are adapted; messages still cross a structured-clone
// and ArrayBuffer-transfer boundary.
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';

export class BrowserWorker {
  constructor(url) {
    this.thread=new Worker(new URL(import.meta.url),{workerData:{module:url.href}});
    this.thread.on('message',data=>this.onmessage?.({data}));
    this.thread.on('error',error=>this.onerror?.({message:error.message}));
  }
  postMessage(message,transfer=[]) {this.thread.postMessage(message,transfer);}
  terminate() {return this.thread.terminate();}
}

if(!isMainThread) {
  globalThis.self={postMessage:(message,transfer=[])=>parentPort.postMessage(message,transfer)};
  await import(workerData.module);
  parentPort.on('message',data=>self.onmessage({data}));
}
