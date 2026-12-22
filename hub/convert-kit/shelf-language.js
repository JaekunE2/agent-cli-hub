let english=false;
const tr=(ko,en)=>english?en:ko;
const enCategories={
  image:['Images','Resize, crop, compress'],pdf:['PDF','Merge, split, convert'],
  media:['Video & audio','Trim, edit, encode'],files:['Files','ZIP, rename, inspect'],
  data:['Data','CSV, tables, statistics'],text:['Text','Count, compare, clean'],
  code:['Development','JSON, code, encoding'],design:['Design','Colors, fonts, layouts'],
  calc:['Calculators','Units, dates, math'],business:['Business','Quotes, costs, schedules'],
  social:['Social','QR, posts, web'],security:['Security','Passwords, hashes']
};
function localize(lang){
  english=lang==='en';
  document.documentElement.lang=english?'en':'ko';
  if(!english)return;
  Object.assign(categories,enCategories);
  q.placeholder='Find a tool · merge PDF, crop image';
  q.setAttribute('aria-label','Search tools');
  $('nav').setAttribute('aria-label','Tools');
  $('#reset').textContent='Reset';
  $('#clear').textContent='Clear recent tools';
  $('[data-view=home]').textContent='Browse';
  $('[data-view=recent]').textContent='Recent';
  $('[data-view=all]').textContent='All';
  counter.textContent='Loading tools…';
}
