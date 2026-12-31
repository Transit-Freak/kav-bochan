// Use the host's authenticated client only on the first-party site. The public
// trial never copies login tokens, tries cross-domain auth or loads the SDK.
(() => {
 if(typeof window==='undefined')return;
 function ready(){
  if(window.KBAccount)window.dispatchEvent(new Event('kb-account-ready'))
 }
 if(window.KBAccount||location.hostname!=='kavbochan.app')return;
 const existing=document.querySelector('script[src^="/account.js"]');
 if(existing){existing.addEventListener('load',ready,{once:true});return}
 const tag=document.createElement('script');
 tag.src='/account.js?v=8';tag.onload=ready;document.head.append(tag)
})();
