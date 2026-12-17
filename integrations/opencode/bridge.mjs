import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

const model = process.env.BASCASO_OPENCODE_MODEL || 'opencode-go/deepseek-v4.1-flash';
const defaultBinary = join(homedir(), '.opencode', 'bin', process.platform === 'win32' ? 'opencode.exe' : 'opencode');
const executable = process.env.BASCASO_OPENCODE_PATH || (existsSync(defaultBinary) ? defaultBinary : 'opencode');
const server = http.createServer((req, res) => {
  const send = (status, data) => { res.writeHead(status, {'Content-Type':'application/json'}); res.end(JSON.stringify(data)); };
  if (req.url === '/api/v1/models/load') return send(200, {status:'loaded'});
  if (req.method === 'GET' && req.url === '/api/v1/models') return send(200, {models:[{key:model,loaded_instances:[{id:model}]}]});
  if (req.method === 'GET' && req.url === '/v1/models') return send(200, {object:'list',data:[{id:model,object:'model',owned_by:'opencode-go'}]});
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return send(404,{error:{message:'Not found'}});
  let body = ''; req.on('data', chunk => { body += chunk; if (body.length > 1000000) req.destroy(); });
  req.on('end', () => {
    let input; try { input = JSON.parse(body); } catch { return send(400,{error:{message:'Invalid JSON'}}); }
    if (!Array.isArray(input.messages) || input.stream) return send(400,{error:{message:'Unsupported request'}});
    const schema = input.response_format?.json_schema?.schema;
    const prompt = input.messages.map(m => `${m.role}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`).join('\n\n') + (schema ? `\n\nReturn only JSON matching this schema: ${JSON.stringify(schema)}` : '');
    const env = {...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify({permission:{'*':'deny'}, autoupdate:false})};
    const proc = spawn(executable, ['run','--standalone','--model',model,'--format','json'], {env, cwd:tmpdir()});
    proc.stdin.end(prompt);
    let out='', err=''; const timeout=setTimeout(()=>proc.kill(),180000);
    proc.stdout.on('data', d=>out+=d); proc.stderr.on('data',d=>err+=d);
    proc.on('error',()=>{clearTimeout(timeout);send(502,{error:{message:'Could not start OpenCode'}})});
    proc.on('close',code=>{clearTimeout(timeout); if(res.writableEnded)return; let text=''; for(const line of out.split('\n')) {try {const event=JSON.parse(line); if(event.type==='text') text+=event.part.text; if(event.type==='error') err+=JSON.stringify(event.error);}catch{}} if(code!==0 || !text) return send(502,{error:{message:'OpenCode failed or returned no text',detail:err.slice(0,1000)}}); send(200,{id:'chatcmpl-'+randomUUID(),object:'chat.completion',created:Math.floor(Date.now()/1000),model,choices:[{index:0,message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:0,completion_tokens:0,total_tokens:0}}); });
  });
});
server.listen(18765,'127.0.0.1');
