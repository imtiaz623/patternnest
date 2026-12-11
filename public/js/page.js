import { mountLayout, setMeta } from './ui.js';
await mountLayout();
setMeta({ title: document.title.split('|')[0].trim(), description: document.querySelector('meta[name=description]')?.content || '' });
