export function csvCell(value){let text=String(value??'');if(/^[\s\u0000-\u0020]*[=+@-]|^[\t\r\n]/u.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}
