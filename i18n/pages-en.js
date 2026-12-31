/* הדפים הקטנים באנגלית (i18n/i18n.js): 404, קישורים, תנאי שימוש והצהרת נגישות.
   תנאי השימוש והצהרת הנגישות הם טקסט משפטי — בדף באנגלית מחליפים את כל התוכן של .wrap בתרגום מלא (PAGES),
   עם שורה בראש שהנוסח העברי הוא המחייב. כשמשנים את הדף בעברית — לעדכן גם כאן, ואת התאריך ב-he
   (השורה "עודכן לאחרונה" של הדף). תאריך שלא תואם — מופיעה הערה שהתרגום ישן מהנוסח העברי. */
(function (I) {
  if (!I) return;
  I.add({
    UI: {
      // 404.html
      'הדף לא נמצא — הקו הבוחן': 'Page not found · HaKav HaBochen', 'הדף לא נמצא': 'Page not found',
      'לדף הבית של הקו הבוחן': 'To the HaKav HaBochen home page',
      // כותרות הדפים
      'קישורים — הקו הבוחן': 'Links · HaKav HaBochen', 'תנאי שימוש ופרטיות — הקו הבוחן': 'Terms of use and privacy · HaKav HaBochen',
      'הצהרת נגישות — הקו הבוחן': 'Accessibility statement · HaKav HaBochen'
    }
  });
  var BIND = '<p class="kb-en-bind">This is an English translation, for convenience. The Hebrew version is the binding one: ' +
    '<a href="?lang=he">read it in Hebrew</a>.</p>';
  var BACK = '<a href="./">← Back to the site</a>';
  var MAIL = '<a href="mailto:shlomihartman@gmail.com">shlomihartman@gmail.com</a>';
  var GH = function (t) { return '<a href="https://github.com/Transit-Freak/kav-bochan' + (t || '') + '" rel="noopener">'; };
  var PAGES = {
    terms: { he: 'עודכן לאחרונה: 20 בדצמבר 2026', html:
      '<h1>Terms of use and privacy</h1>' +
      '<p class="mut">Last updated: 20 December 2026</p>' + BIND +
      '<div class="box"><b>What changed in the last update</b><ul>' +
        '<li>A new section on Bochani, the site assistant: it runs on Claude by Anthropic, the questions and files you attach go to its server and to Anthropic, and the file is deleted after the answer. It also says what is kept and what not to send to it (<a href="#bochani">section 5</a>).</li>' +
        '<li>Open license: the code is under the MIT license, and the texts, tables, maps and analyses are under CC BY 4.0, also for commercial use.</li>' +
        '<li>The same attribution in every section: source, a link to the page and the date.</li>' +
        '<li>Automated use: you may download the data in reasonable amounts. You may not contact Bochani outside the chat window on the site, or get around the limit on questions.</li>' +
        '<li>Kamatera and Anthropic were added to the list of outside providers, and it now says that the site was written with the help of Claude by Anthropic.</li>' +
      '</ul></div>' +
      '<p>"HaKav HaBochen" is a free volunteer project that examines public transport in Israel. The site is not an official site, and it is not connected to the Ministry of Transport, Israel Railways, the public transport operators or any other body. Using the site is free, needs no registration, and is subject to these terms.</p>' +
      '<h2>1. Where the data comes from</h2>' +
      '<p>Everything shown on the site is calculated automatically from public data published by others:</p><ul>' +
        '<li><b>The Ministry of Transport</b>: the timetable and route files (GTFS), the licensed timetables of the lines, the vehicle databases and the tenders for operating lines published on the government procurement portal.</li>' +
        '<li><b>The location feed</b> of buses and trains (SIRI), through "DataBus" of the "Open Bus" project of the Public Knowledge Workshop (HaSadna).</li>' +
        '<li><b>The Central Bureau of Statistics</b>, <b>the Israel Meteorological Service</b> and <b>the Licensing Office</b>, depending on the tool.</li>' +
        '<li><b>OpenStreetMap</b> for the maps and street names (ODbL license).</li></ul>' +
      '<p>The raw data belongs to whoever published it and is subject to their terms of use. The site does not own this data and grants no rights in it.</p>' +
      '<h2>2. What you may do with what the site shows</h2>' +
      '<p>You may quote, screenshot and share the results of the site (tables, indices, maps, rankings), including in articles, on social networks and in requests to authorities, provided that you name the source ("HaKav HaBochen"), add a link to the relevant page and give the date the information was taken, because the data is updated all the time. You may not present the results as official information of the Ministry of Transport or of any operator.</p>' +
      '<p>Images and texts uploaded to a board in "Line change slides" are the responsibility of whoever uploaded them. Do not upload offensive content, or content you have no right to use.</p>' +
      '<p><b>Automated use.</b> You may download the site\'s data with automated tools, in a reasonable amount that does not overload the site. The data files are also open on the project page on ' + GH() + 'GitHub</a>, and it is better to download them from there. <strong>Exception:</strong> you may not contact Bochani in an automated way or outside the chat window on the site (for example directly to its server), and you may not get around the limit on the number of questions.</p>' +
      '<h2>3. Limitation of liability (please read)</h2>' +
      '<div class="box"><p>The site shows an independent analysis, made in good faith, by software, and without a manual check of every figure. It may contain errors: data missing at the source, a corrupted location broadcast, a file that was read incorrectly, or a calculation that does not fit an unusual case.</p></div><ul>' +
        '<li>The rankings and labels on the site ("Kav Pach", "The Golden Line", "the most broken", punctuality percentages by operator, and so on) are the result of a formula explained in each tool, not a judgement of the quality of any company, driver or person.</li>' +
        '<li>Before any decision that relies on information from the site, for example planning a trip, contacting an authority or publishing, check it against the official source. In tools that quote documents (for example the tender summary) the source itself is always shown too, and if there is a contradiction the original document prevails.</li>' +
        '<li>The site is provided as is. To the extent the law allows, the site owner will not be liable for any damage caused by using the site, by relying on its information, or by it being unavailable. The site may change, stop or close at any time.</li></ul>' +
      '<h2>4. Found an error? Appear on the site and want to respond?</h2>' +
      '<p>Corrections are welcome. If you found a wrong figure, or if you are a body that appears on the site and you think the information about you is inaccurate or unfair, write to ' + MAIL + '. The request will be checked and, if needed, the information will be corrected, clarified or removed within a reasonable time. You can also open an issue on the project page on ' + GH('/issues') + 'GitHub</a>. All corrections are recorded in the project\'s public change log.</p>' +
      '<h2 id="bochani">5. Bochani, the site assistant</h2>' +
      '<p>Bochani is an assistant that answers questions about public transport from the site\'s data. It runs on Claude, an artificial intelligence model by Anthropic.</p><ul>' +
        '<li><b>Where the questions go.</b> The question, the conversation before it and a file you attach (CSV or Excel) are sent to Bochani\'s server, hosted by Kamatera, and from there to Anthropic for processing. The file is deleted from the server after the answer. The IP address is used only to limit the number of questions per day, and is not stored.</li>' +
        '<li><b>What is kept.</b> When something is missing from the site, when Bochani could not answer, when you suggest an idea or when it turns out it was wrong, a short note of the question is recorded for the site\'s creator, without identifying details. Marking 👍 or 👎 sends him the question and the answer. If you tick "don\'t save" in the chat window, only the fact that there was a question is kept, without the text.</li>' +
        '<li><b>What not to send.</b> Do not write to Bochani, or attach files, with personal details, yours or anyone else\'s.</li>' +
        '<li><b>Errors.</b> Bochani can make mistakes, like any artificial intelligence system. Everything in section 3 also applies to its answers, and before a decision check in the tool itself on the site.</li></ul>' +
      '<h2>6. Privacy: what is kept about you</h2>' +
      '<p>In short: almost nothing. Registering on the site is optional, and there are no ads, tracking tools or tracking cookies.</p><ul>' +
        '<li><b>Notifications in "Line History".</b> If you choose to get notifications about changes to lines, you sign up through the OneSignal service. It keeps a technical identifier of the browser and your choices (which lines or cities, which kinds of change and how often). No name, email address or phone number is kept there. You can stop at any moment: turn off notifications with the button on the site or in the browser settings, and the identifier is then deleted.</li>' +
        '<li><b>An account on the site (optional).</b> If you open an account to save boards in "Line change slides" or to play The Lines Game, the Supabase service keeps the username, the password (stored securely by Supabase, not on the site itself) and the boards you chose to save: the lines, the design, the texts and the images you added. If you sign in with Google, the name and email address of the Google account are kept too. Only the account owner sees their boards. In The Lines Game it is also kept whether the account got a beta place or is on the waiting list. You can delete any board at any moment, and ask by email to delete the whole account. For signed-in users, the preferences chosen in My area are also kept in the account: favorite tools, their place, board preferences and whether to show the holidays on the site, so that they appear on another device too.</li>' +
        '<li><b>Preferences.</b> Settings such as larger text, contrast, the last tool you opened or the last line you searched for are kept only on your device (the browser\'s local storage) and are not sent anywhere. The exception: the preferences of My area, for those signed in to an account (see above).</li>' +
        '<li><b>Ranks and missions.</b> The points, missions and rank are kept only in your browser (local storage). They are not sent anywhere, there is no leaderboard, and clearing the site\'s data in the browser resets them.</li>' +
        '<li><b>Outside providers.</b> To show the pages, your browser contacts the servers of other bodies, which see your IP address as on any site: GitHub (hosting the site and the data), Cloudflare (the kavbochan.app domain), Google Fonts (the font), OpenStreetMap (the map tiles), unpkg (code libraries), OneSignal (only for those who signed up for notifications), Supabase (only for those who sign in to an account), and Kamatera and Anthropic (only for those who ask Bochani, see section 5). Each of them has its own privacy policy.</li>' +
        '<li><b>Emails.</b> An email you send is kept in the mailbox only to handle the request. We usually answer a request, including a request to delete the account, within 10 business days, and no later than 30 days.</li></ul>' +
      '<h2>7. The code and the name</h2>' +
      '<p>The site\'s code is open to read on ' + GH() + 'GitHub</a>. The name "HaKav HaBochen", the names of the tools and the logo belong to the project. Third-party libraries the site loads (React, Leaflet, Babel, Tailwind) remain under their own licenses. The site was written with the help of Claude, the artificial intelligence model by Anthropic, following the directions of the site owner.</p>' +
      '<h2 id="copyright">8. Copyright and license</h2>' +
      '<p>© 2026 Shlomo Hartman. The idea, the planning, the editing and the choice of what to show: Shlomo Hartman. The site was built with artificial intelligence following his directions, and every change to it is recorded with a date in the change log. You may copy and use anything from the site (data, tables, maps, texts and code), also for commercial use, provided that you name the source as in section 2: "HaKav HaBochen", a link to the page and a date. Do not present the site or parts of it as the work of someone else.</p><ul>' +
        '<li><b>The code</b> is under the <a href="https://opensource.org/license/mit" rel="noopener">MIT</a> license (the LICENSE file on the project page on GitHub).</li>' +
        '<li><b>The texts, tables, maps and analyses</b> are under the <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a> license.</li></ul>' +
      '<p><strong>Exception:</strong> the "Industrial Zone Access" page was made together with the Histadrut and the rights in it are shared; copying from it only with written permission. The raw data of the Ministry of Transport and of the other government sources is open to everyone and is not ours: it stays under the license terms of its source, and OpenStreetMap data under the ODbL license. The licenses in this section apply only to the site\'s code, texts and analyses.</p>' +
      '<h2>9. General</h2>' +
      '<p>These terms may be updated; the current version is the one on this page, with the update date at the top. Israeli law applies to the use of the site. Questions: ' + MAIL + '.</p>' +
      '<p><a href="links.html">Links</a> · <a href="accessibility.html">Accessibility statement</a> · ' + BACK + '</p>' },

    accessibility: { he: 'עודכן לאחרונה: נובמבר 2026', html:
      '<h1>Accessibility statement</h1>' +
      '<p class="mut">Last updated: November 2026</p>' + BIND +
      '<p>"HaKav HaBochen" is a free volunteer project for analysing public transport data in Israel. We try to make the site and all its tools accessible to the whole public, including people with disabilities, in the spirit of the Israeli standard for web accessibility (IS 5568, based on the WCAG guidelines at level AA).</p>' +
      '<h2>What the site has</h2><ul>' +
        '<li>An accessibility button (the blue symbol) in the top bar of every page: text enlargement in two steps, high contrast, grayscale, highlighted links, a readable font, a large mouse cursor and stopping animations. The preferences are kept on the device between visits and in all the tools, and a "Reset" button returns everything to normal.</li>' +
        '<li>The button itself works with the keyboard: it opens with Enter or Space, and Esc closes it and returns the focus to it. It always sits in the same place in the top bar, does not move and does not hide buttons or content on the page.</li>' +
        '<li>Full keyboard navigation: tabs, timelines, lists and buttons respond to Tab, Enter and Space.</li>' +
        '<li>Screen reader support: state labels for collapsible buttons, a text summary for maps ("3 stops added, 2 removed"), and labels for all actions.</li>' +
        '<li>Color contrast that meets the standard\'s requirements for body text.</li>' +
        '<li>Explanations that open on tap (not only on mouse hover), so they also work on touch screens.</li></ul>' +
      '<h2>What is not perfect yet</h2><ul>' +
        '<li>The interactive maps (OpenStreetMap/Leaflet) are limited by nature with a screen reader, so the information is always shown next to them as text too.</li>' +
        '<li>Some of the large tables are easier to use on a wide screen.</li>' +
        '<li>The English version is a translation; some parts of the site (names without an official English form, The Lines Game and Kav Bug) are only in Hebrew.</li></ul>' +
      '<h2>Ran into a problem? Want to report an accessibility issue?</h2>' +
      '<p>Write to the site\'s accessibility coordinator, Shlomo Hartman: ' + MAIL + '</p>' +
      '<p>You can also open an issue on the project page: ' + GH('/issues') + 'github.com/Transit-Freak/kav-bochan/issues</a></p>' +
      '<p>' + BACK + '</p>' },

    links: { he: 'עודכן לאחרונה: ספטמבר 2026', html:
      '<h1>Links</h1>' +
      '<p class="mut">Last updated: September 2026</p>' +
      '<p>What lies outside the site and is worth knowing: other people\'s sites that do things this one doesn\'t, the sources all the tools here are built on, and the partners. All outside sites are their owners\' responsibility; we link to them, we don\'t vouch for them.</p>' +
      '<h2>Other people\'s sites that complement this one</h2>' +
      '<div class="site"><img src="goinfo-logo.png" alt="GoInfo"><div><b><a href="https://goinfo.co.il" target="_blank" rel="noopener">GoInfo</a></b> <small>· Ram Agmon</small>' +
        '<p>A set of tools for civic intelligence and for encouraging social involvement: maps of public transport lines, line quality, walking routes by shade and trees, hazards, real estate and more. We both work on public transport and want the information to reach the public, so I promote his work and he promotes mine.</p></div></div>' +
      '<div class="site"><div class="ico">🚌</div><div><b><a href="https://open-bus-map-search.hasadna.org.il/" target="_blank" rel="noopener">DataBus, the bus map</a></b> <small>· The Public Knowledge Workshop (HaSadna)</small>' +
        '<p>Where every bus in the country was, trip by trip, from the Ministry of Transport\'s location feed. The other side of the indices here: we have the summary, they have the single trip. Some of the tools here link directly to the trip on their site.</p></div></div>' +
      '<div class="site"><div class="ico">📢</div><div><b><a href="https://bus-alerts.com/" target="_blank" rel="noopener">Public transport service alerts</a></b> <small>· bus-alerts.com</small>' +
        '<p>All the Ministry of Transport\'s notices about temporary changes in one place: roadworks, detours, cancelled stops and changed hours, with a map for each notice. Its code is open and in the public domain, and Service Alerts here is built on the data it collects.</p></div></div>' +
      '<h2>The sources the site is built on</h2><ul class="src">' +
        '<li><a href="https://www.gov.il/he/departments/general/gtfs_general_transit_feed_specifications" target="_blank" rel="noopener">The Ministry of Transport timetable (GTFS)</a><small>All the lines, stops and trips, every day. The basis of Line History, Next Stop, The Skipping Line, Double Platform, Fares and both indices.</small></li>' +
        '<li><a href="https://open-bus-stride-api.hasadna.org.il/docs" target="_blank" rel="noopener">The location feed (SIRI) through DataBus</a><small>The location of every bus and train, every minute. A data source for Kol Yeda and the Rail Reliability Index.</small></li>' +
        '<li><a href="https://data.gov.il/he/datasets/ministry_of_transport/licensing_bus_system" target="_blank" rel="noopener">Bus system licensing</a><small>Which vehicle is set for each line, in the government database. Vehicle type discrepancies in Kol Yeda.</small></li>' +
        '<li><a href="https://data.gov.il/he/datasets/ministry_of_transport/kli_rechev_ciburiim" target="_blank" rel="noopener">Active public vehicles</a><small>Every bus in the country: model, year, owner. Together with <a href="https://data.gov.il/he/datasets/ministry_of_transport/bus_fleet" target="_blank" rel="noopener">bus fleets</a> (armour, mileage, seats). Bus Fleet.</small></li>' +
        '<li><a href="https://www.cbs.gov.il/" target="_blank" rel="noopener">The Central Bureau of Statistics</a><small>Towns, population and statistical areas. Industrial Zone Access and Kav Pach.</small></li>' +
        '<li><a href="https://bus-alerts.com/" target="_blank" rel="noopener">The Ministry of Transport\'s service alerts, through bus-alerts.com</a><small>Roadworks, detours and temporary changes to lines. Service Alerts, and "temporary change" in Line History.</small></li>' +
        '<li><a href="https://www.openstreetmap.org/" target="_blank" rel="noopener">OpenStreetMap</a><small>The maps, the streets and the industrial zones. The background of every map on the site, and the walking times.</small></li></ul>' +
      '<p class="mut">The raw data belongs to whoever published it and is subject to their terms of use. How each tool uses it is written in the "how it is measured" explanation at the bottom of the tool, and in detail in the <a href="https://github.com/Transit-Freak/kav-bochan#readme" target="_blank" rel="noopener">repository description</a>.</p>' +
      '<h2>Partners</h2>' +
      '<div class="site"><img src="parks/histadrut-logo.png" alt="Public Transport Promotion Department, Histadrut"><div><b><a href="parks/">The Public Transport Promotion Department at the Histadrut</a></b> <small>· with "Far but Equal"</small>' +
        '<p>The partners in Industrial Zone Access: a public transport access score for 414 industrial and employment zones.</p></div></div>' +
      '<p style="margin-top:22px"><a href="terms.html">Terms of use and privacy</a> · <a href="accessibility.html">Accessibility statement</a> · ' + BACK + '</p>' }
  };
  var page = (/\/(terms|accessibility|links)(\.html)?$/.exec(location.pathname) || [])[1];
  I.css('html[data-kb-lang="en"] .wrap>[data-a11y-slot]{float:right!important;margin:0 0 8px 12px!important}' +
    'html[data-kb-lang="en"] .wrap>.kb-lang{float:right;margin:4px 8px 8px 0}@media(max-width:480px){html[data-kb-lang="en"] .wrap>h1{clear:both}}' +
    'html[data-kb-lang="en"] ul{padding-right:0;padding-left:20px}html[data-kb-lang="en"] ul.src{padding-left:0}' +
    '.kb-en-bind{background:#fef9c3;border:1px solid #fde68a;border-radius:10px;padding:8px 12px;font-size:14px!important;color:#713f12!important}' +
    'html.kb-dark .kb-en-bind{background:#3a3212;border-color:#6b5a1a;color:#fde68a!important}' +
    '.kb-en-old{font-size:13px!important;color:#9a3412!important}');
  if (!page || !PAGES[page]) return;
  function swap() {
    var w = document.querySelector('.wrap'); if (!w || w.getAttribute('data-kb-en')) return;
    var P = PAGES[page], mut = w.querySelector('.mut'), he = mut ? mut.textContent.trim() : '';
    var slot = w.querySelector('[data-a11y-slot]'), tg = w.querySelector('.kb-lang');
    w.innerHTML = '<span data-kb-slot></span>' + P.html;
    // הדף בעברית עודכן אחרי התרגום — אומרים את זה
    if (he && he !== P.he) {
      var n = document.createElement('p'); n.className = 'kb-en-old';
      n.textContent = 'The Hebrew version was updated after this translation was made. See the Hebrew version for the latest text.';
      var b = w.querySelector('.kb-en-bind') || w.querySelector('.mut'); b.parentNode.insertBefore(n, b.nextSibling);
    }
    var ph = w.querySelector('[data-kb-slot]');
    if (slot) ph.parentNode.replaceChild(slot, ph); else ph.remove();
    if (tg && slot) slot.parentNode.insertBefore(tg, slot);
    w.setAttribute('data-kb-en', '1');
    if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', swap); else swap();
})(window.KBI18N);
