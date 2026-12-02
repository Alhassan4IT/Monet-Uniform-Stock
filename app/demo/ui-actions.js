// Declarative UI dispatch: no eval, Function constructor or executable HTML event attributes.
const chains={
 'updateReturnItems();updateExchangeValue()':['updateReturnItems','updateExchangeValue'],
 'updateReturnLimit();updateExchangeValue()':['updateReturnLimit','updateExchangeValue']
};
export function runAction(source,element,actions,context){
 if(typeof source!=='string'||source.length>1500)throw Error('Invalid action.');
 if(chains[source]){for(const name of chains[source])actions[name]();return;}
 if(source==="document.body.classList.remove('menu')")return context.document.body.classList.remove('menu');
 if(source==="document.body.classList.toggle('menu')")return context.document.body.classList.toggle('menu');
 if(source==="document.querySelector('#collectorField').hidden=!this.checked"){context.document.querySelector('#collectorField').hidden=!element.checked;return;}
 if(source==='this.parentElement.remove();saleTotal()'){element.parentElement.remove();return actions.saleTotal();}
 if(source==='window.print()')return context.print();
 const route=/^location\.hash='([a-z-]+)'$/.exec(source);if(route){context.location.hash=route[1];return;}
 const match=/^([A-Za-z][A-Za-z0-9]*)\((.*)\)$/.exec(source);if(!match||!Object.hasOwn(actions,match[1])||typeof actions[match[1]]!=='function')throw Error('Unsupported action.');
 const raw=match[2].trim(),args=[];
 if(raw){const tokens=raw.match(/'(?:[^'\\]|\\['\\])*'|"(?:[^"\\]|\\["\\])*"|this\.value|this\.checked|this|true|false|null|-?\d+(?:\.\d+)?/g);if(!tokens||tokens.join(',').replace(/\s/g,'')!==raw.replace(/\s/g,''))throw Error('Invalid action arguments.');for(const token of tokens){if(token==='this')args.push(element);else if(token==='this.value')args.push(element.value);else if(token==='this.checked')args.push(element.checked);else if(token.startsWith("'"))args.push(token.slice(1,-1).replace(/\\(['\\])/g,'$1'));else args.push(JSON.parse(token));}}
 return actions[match[1]](...args);
}
export function installActions(actions,context=window){for(const [event,attribute] of [['click','data-action'],['change','data-change'],['input','data-input']])context.document.addEventListener?.(event,e=>{const element=e.target.closest?.('['+attribute+']');if(!element||element.disabled)return;try{const result=runAction(element.getAttribute(attribute),element,actions,context);Promise.resolve(result).catch(error=>actions.actionError?.(error.message));}catch(error){actions.actionError?.(error.message);}});}
