import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {mountBlendEditor} from '../../web/shared/blendEditor.js';

test('custom stops can be edited, reversed and applied with a part domain',()=>{
  const {document,window}=parseHTML('<html><body><details></details></body></html>');
  const host=document.querySelector('details'),applied=[];
  const recipe={a:1,b:2,percent:50,gradient:{start:80,end:20,curve:'custom',perPart:true,points:[[0,80],[.4,35],[1,20]]}};
  const editor=mountBlendEditor(host,{read:()=>({key:'model',target:'bambu',reels:[{color:'#FF0000',type:'PLA'},{color:'#0000FF',type:'PLA'}],sources:{1:'#800080'},manual:{1:recipe},current:{}}),apply:(...args)=>applied.push(args)});
  editor.render();
  const $=q=>host.querySelector(q),event=(q,type)=>$(q).dispatchEvent(new window.Event(type,{bubbles:true}));
  // Linkedom does not implement select.value or checked as a browser does.
  for(const node of host.querySelectorAll('select'))Object.defineProperty(node,'value',{configurable:true,writable:true,value:node.querySelector('[selected]')?.value||node.firstElementChild?.value});
  $('[data-per-part]').checked=true;
  $('[data-gradient-stops]').value='0,80\n40,35\n100,20';event('[data-gradient-stops]','input');
  assert.equal($('[data-blend-apply]').disabled,false);
  event('[data-blend-apply]','click');assert.deepEqual(applied[0][1].gradient,recipe.gradient);
  $('[data-gradient-stops]').value='0,80\n40,35\n40,20';event('[data-gradient-stops]','input');
  assert.equal($('[data-blend-apply]').disabled,true);
  assert.match($('[data-blend-error]').textContent,/stops/);
  $('[data-gradient-stops]').value='0,80\n40,35\n100,20';event('[data-gradient-stops]','input');
  event('[data-reverse]','click');
  assert.equal($('[data-gradient-stops]').value,'0, 20\n60, 35\n100, 80');
  assert.deepEqual(recipe.gradient.points,[[0,80],[.4,35],[1,20]],'editing cannot mutate the saved recipe');
});
