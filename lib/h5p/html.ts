/**
 * S84 (owner 29/11): a lesson block that is an HTML file the instructor made (a slide deck, an interactive activity…).
 * It runs in a sandboxed frame with its own strict policy: scripts run, but the page cannot reach our site, the
 * student's account or the network (no fetch, no outside images); only the Google fonts are allowed.
 * Answers (owner 29/11 «اخد إجابات ودرجات الأسئلة»):
 *   - automatic for TechNova doc-builder decks: a click on an option button `[data-ok]` (question text in `.qtext` of the
 *     same `.slide`) is recorded — first try right / wrong, tries; the score = right on the first try / questions in the file;
 *   - any file: TechNova.answer({ id, question, answer, correct, score, max }) and TechNova.done(score?, max?).
 * The page tells the lesson with postMessage; the lesson saves it (H5PResult.details). Pure (tests/html-block.test.ts).
 */

export const MAX_HTML_BYTES = 10 * 1024 * 1024 // the proxy lets 10 MB through
export const MAX_ANSWERS = 200

/** The policy sent with the file (also as a <meta> for old browsers). */
export const HTML_BLOCK_CSP = [
  'sandbox allow-scripts allow-popups',
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com data:',
  'img-src data: blob:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

/**
 * Final test 14/12: the safe frame has no browser storage — a lesson file that only READ localStorage (most files made with an AI
 * tool do) threw an error on its first line and the whole activity stayed dead. Such a file now gets an empty storage that lives as
 * long as the page; what must stay is kept with TechNova.save().
 */
export const STORAGE_SHIM = `(function(){function M(){var d={},h=Object.prototype.hasOwnProperty;return{getItem:function(k){k=String(k);return h.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}
['localStorage','sessionStorage'].forEach(function(n){try{window[n].length}catch(e){try{Object.defineProperty(window,n,{value:M(),configurable:true})}catch(x){}}});
try{document.cookie}catch(e){try{Object.defineProperty(document,'cookie',{get:function(){return ''},set:function(){},configurable:true})}catch(x){}}})();`

export const MAX_STATE_BYTES = 64 * 1024
export type HtmlMode = 'student' | 'preview'

/**
 * The bridge added to the file (S84 + S84-b, owner 29/11). The page gets `window.TechNova`:
 *   answer({id,question,answer,correct,score,max}) · done(score?, max?) · progress(pct 0-100)
 *   save(state) — any JSON object up to 64 KB, kept on the server (every 3 s and when the page closes)
 *   onRestore(fn) — fn(state | null, info) once, with what was saved before (null = start from the beginning);
 *                    info = { sameVersion, savedAt } (sameVersion false = the instructor uploaded a new version)
 *   clear() — forget the saved state · mode ('student' | 'preview') · version (the file version)
 * TechNova doc-builder decks need nothing: question buttons [data-ok] are read, the current slide + answers are saved
 * and restored by themselves (unless the file calls save() itself), and the instructor notes (#notes) are hidden for students.
 */
export function bridgeScript(blockId: string, opts: { mode?: HtmlMode; version?: string } = {}): string {
  const id = JSON.stringify(blockId)
  const mode = JSON.stringify(opts.mode ?? 'preview')
  const version = JSON.stringify(opts.version ?? '')
  return `<script>${STORAGE_SHIM}(function(){var B=${id};var MODE=${mode};var VER=${version};var A={};var order=[];var own=false;var restored=null;var gotRestore=false;var cbs=[];
function s(m){try{parent.postMessage(Object.assign({source:'tn-h5p',blockId:B},m),'*')}catch(e){}}
function txt(el){return el?String(el.innerText||el.textContent||'').replace(/\\s+/g,' ').trim().slice(0,300):''}
function qOf(sl,b){var l=sl.querySelectorAll('.qtext'),r=l[0];for(var i=1;i<l.length;i++){if(l[i].compareDocumentPosition(b)&4)r=l[i]}return txt(r)||txt(sl.querySelector('h2'))}
function rec(a,silent){if(!a||!a.id)return;var k=String(a.id).slice(0,80);var o=A[k];
 if(!o){o=A[k]={id:k,question:String(a.question||'').slice(0,300),answer:String(a.answer||'').slice(0,200),correct:a.correct===true,firstCorrect:a.correct===true,tries:0,score:typeof a.score==='number'?a.score:null,max:typeof a.max==='number'?a.max:null};order.push(k)}
 else{o.answer=String(a.answer||'').slice(0,200);o.correct=a.correct===true;if(typeof a.score==='number')o.score=a.score;if(typeof a.max==='number')o.max=a.max}
 if(!silent){o.tries++;s({type:'answer',answer:o});autoSave()}}
function total(){var n=document.querySelectorAll('.qtext').length;return Math.max(n,order.length)}
function auto(){var c=0;order.forEach(function(k){if(A[k].firstCorrect)c++});return{score:c,max:total()}}
function slides(){return [].slice.call(document.querySelectorAll('.slide'))}
function curSlide(){var all=slides();for(var i=0;i<all.length;i++){if(all[i].classList.contains('active'))return i}var v=-1;for(var j=0;j<all.length;j++){if(all[j].offsetHeight>0){if(v>=0)return -1;v=j}}return v}
function sendState(st){var j;try{j=JSON.stringify(st)}catch(e){return false}if(!j||j.length>${MAX_STATE_BYTES})return false;s({type:'state',state:st,version:VER});return true}
var autoT=null;function autoNow(){if(own)return;clearTimeout(autoT);sendState({__auto:1,slide:curSlide(),answers:order.map(function(k){return A[k]})})}
function autoSave(){if(own)return;clearTimeout(autoT);autoT=setTimeout(autoNow,400)}
function deliver(){if(!gotRestore)return;var info={sameVersion:!restored||restored.version===VER,savedAt:restored&&restored.savedAt||null};var st=restored?restored.state:null;
 while(cbs.length){var f=cbs.shift();try{f(st,info)}catch(e){}}}
function autoRestore(){if(own||!restored||!restored.state||!restored.state.__auto||restored.version!==VER)return;var st=restored.state;
 (st.answers||[]).forEach(function(a){rec(a,true);if(A[a.id]){A[a.id].tries=a.tries||1;A[a.id].firstCorrect=a.firstCorrect===true}});
 if(typeof st.slide==='number'&&st.slide>0&&typeof window.show==='function'){try{window.show(st.slide)}catch(e){}}}
window.TechNova={mode:MODE,version:VER,
 answer:function(a){rec(a)},
 done:function(score,max){var x=auto();s({type:'result',score:typeof score==='number'?score:(x.max?x.score:null),max:typeof max==='number'?max:(x.max||null),completed:true,details:order.map(function(k){return A[k]})})},
 progress:function(pct){s({type:'progress',pct:Math.max(0,Math.min(100,Number(pct)||0))})},
 save:function(state){own=true;if(!sendState(state)){try{console.warn('TechNova.save: the state must be JSON and at most 64 KB')}catch(e){}return false}return true},
 onRestore:function(fn){if(typeof fn==='function'){own=true;cbs.push(fn);deliver()}},
 clear:function(){s({type:'clear'})}
};
if(MODE==='student'){var st=document.createElement('style');st.textContent='#notes,.tn-teacher-only{display:none!important}';(document.head||document.documentElement).appendChild(st)}
var pend={};
document.addEventListener('click',function(e){var b=e.target&&e.target.closest?e.target.closest('[data-ok]'):null;if(!b)return;
 var sl=b.closest('.slide')||document.body;var n=slides().indexOf(sl)+1;
 var q=qOf(sl,b);var spans=b.querySelectorAll('span');var ans=txt(spans.length>1?spans[spans.length-1]:b);
 if(b.getAttribute('data-ok')==='?'&&!b.__tn){e.preventDefault();e.stopImmediatePropagation();var k=Number(b.getAttribute('data-tnk'));if(pend[k])return;pend[k]=b;s({type:'check',k:k,question:(n?'('+n+') ':'')+q,answer:ans});return}
 b.__tn=false;
 rec({id:'s'+n+':'+q.slice(0,40),question:(n?'('+n+') ':'')+q,answer:ans,correct:b.getAttribute('data-ok')==='1'})},true);
window.addEventListener('message',function(e){var d=e&&e.data;if(d==='tn:done'){window.TechNova.done();return}
 if(d&&d.type==='tn:verdict-fail'){delete pend[d.k];return}
 if(d&&d.type==='tn:kept'){var kb=pend[d.k]||document.querySelector('[data-tnk="'+Number(d.k)+'"]');delete pend[d.k];if(!kb)return;var kg=kb.parentNode?kb.parentNode.querySelectorAll('[data-tnk]'):[kb];[].forEach.call(kg,function(x){x.style.pointerEvents='none';x.style.opacity='.55'});kb.style.opacity='1';kb.style.outline='3px solid #4F46E5';var ks=kb.closest('.slide')||document.body;var kq=qOf(ks,kb);var kn=slides().indexOf(ks)+1;rec({id:'s'+kn+':'+kq.slice(0,40),question:(kn?'('+kn+') ':'')+kq,answer:txt(kb),correct:false});return}
 if(d&&d.type==='tn:verdict'){var b=pend[d.k];delete pend[d.k];if(!b)return;(d.right||[]).forEach(function(r){var x=document.querySelector('[data-tnk="'+r+'"]');if(x)x.setAttribute('data-ok','1')});
  if(!d.ok)b.setAttribute('data-ok','0');var grp=b.parentNode?b.parentNode.querySelectorAll('[data-ok="?"]'):[];[].forEach.call(grp,function(x){x.setAttribute('data-ok','0')});b.__tn=true;b.click();return}
 if(d&&d.type==='tn:restore'&&!gotRestore){gotRestore=true;restored=d.saved||null;deliver();autoRestore()}});
function ready(){s({type:'ready',version:VER,mode:MODE});
 if(window.MutationObserver){var last=-2;new MutationObserver(function(){var c=curSlide();if(c!==last){last=c;if(gotRestore)autoNow()}}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['class']})}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();
})();</script>`
}

/** Puts the bridge right after <head> (or at the top when the file has no head). */
export function injectBridge(html: string, blockId: string, opts: { mode?: HtmlMode; version?: string } = {}): string {
  const tag = bridgeScript(blockId, opts)
  const meta = `<meta http-equiv="Content-Security-Policy" content="${HTML_BLOCK_CSP.replace(/^sandbox[^;]*;\s*/, '').replace(/"/g, '&quot;')}">`
  const m = html.match(/<head[^>]*>/i)
  if (m && m.index !== undefined) {
    const at = m.index + m[0].length
    return html.slice(0, at) + meta + tag + html.slice(at)
  }
  return `<!doctype html><meta charset="utf-8">${meta}${tag}${html}`
}

export interface AnswerRow { id: string; question: string; answer: string; correct: boolean; firstCorrect: boolean; tries: number; score: number | null; max: number | null }

/** Cleans the answers a frame sent (never trust the page): at most 200, short texts. */
export function cleanAnswers(v: unknown): AnswerRow[] {
  if (!Array.isArray(v)) return []
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(x, 10000)) : null)
  return v.slice(0, MAX_ANSWERS).flatMap((r) => {
    if (!r || typeof r !== 'object') return []
    const o = r as Record<string, unknown>
    const id = String(o.id ?? '').slice(0, 80)
    if (!id) return []
    return [{ id, question: String(o.question ?? '').slice(0, 300), answer: String(o.answer ?? '').slice(0, 200), correct: o.correct === true, firstCorrect: o.firstCorrect === true, tries: Math.max(1, Math.min(Number(o.tries) || 1, 999)), score: num(o.score), max: num(o.max) }]
  })
}

/**
 * S91 (owner 29/11): the check shown when an HTML file is uploaded — questions found, size, things from outside that
 * the closed frame will block (only Google fonts pass), and whether the file already talks to TechNova.
 */
export function checkHtmlFile(html: string, bytes: number, gzBytes: number) {
  const questions = new Set<string>()
  const optRe = /data-ok\s*=\s*["']?[01]/gi
  const qtext = (html.match(/class\s*=\s*["'][^"']*\bqtext\b/gi) ?? []).length
  const opts = (html.match(optRe) ?? []).length
  const urls = new Set<string>()
  const re = /(?:src|href)\s*=\s*["'](https?:\/\/[^"'\s>]+)|url\(\s*["']?(https?:\/\/[^"')\s]+)|@import\s+(?:url\()?["']?(https?:\/\/[^"')\s;]+)|fetch\(\s*["'](https?:\/\/[^"']+)/gi
  for (const m of html.matchAll(re)) {
    const u = m[1] ?? m[2] ?? m[3] ?? m[4]
    if (!u) continue
    let host = ''
    try { host = new URL(u).host } catch { continue }
    if (host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com' || host === 'www.w3.org') continue
    urls.add(host)
  }
  for (let i = 0; i < qtext; i++) questions.add(String(i))
  return {
    bytes, gzBytes,
    questions: qtext || (opts ? 1 : 0),
    optionButtons: opts,
    blocked: [...urls].slice(0, 20),
    usesTechNova: /TechNova\.(save|answer|done|onRestore|progress)/.test(html),
    slides: (html.match(/class\s*=\s*["'][^"']*\bslide\b/gi) ?? []).length,
  }
}
