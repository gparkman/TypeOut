export const $ = id => document.getElementById(id);
export const icon = name => { const t = document.createElement('template'); t.innerHTML = `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`; return t.content; };
