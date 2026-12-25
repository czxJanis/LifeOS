import { getLlama } from '../llm/node_modules/node-llama-cpp/dist/index.js';
const llama=await getLlama({gpu:false,build:'never'});
console.log('Bundled CPU inference runtime OK');
await llama.dispose();
