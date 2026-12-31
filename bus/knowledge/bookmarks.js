// Old bookmarks encode an ISO date, 7 or 30 days, a tab and sometimes a doubly
// escaped query. The original view handles complex reports without losing filters.
(function(){
 const old=location.hash.slice(1);
 if(!old||old.startsWith('v1/'))return;
 const [period,view,filters]=old.split('/');
 const known=/^(?:\d{4}-\d\d-\d\d(?:~\d{4}-\d\d-\d\d)?|7|30)(?:-(?:wk|fri|sat))?$/.test(period);
 if(!known)return;
 const pages={overview:'home',ops:'agency',region:'city',city:'city',stop:'stop',line:'line',vehicle:'exceptions',early:'early',dep:'depart',blame:'lay',bunch:'bunch',vanish:'vanish',worst:'worst',gps:'gps'};
 const route=pages[view||'overview'];
 if(!route||filters||view==='region'||view==='ops'||period.startsWith('7')&&period.includes('-')||/^30-/.test(period)){
  location.replace('classic.html'+location.search+location.hash);return
 }
 window.knowledgeBookmark={period,route}
})();
