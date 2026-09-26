'use strict';
const icons={
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',chevron:'<path d="m9 5 7 7-7 7"/>',
  book:'<path d="M12 6v15M12 6C9 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 2Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon:'<path d="M20 15.2A8.7 8.7 0 0 1 8.8 4 8.7 8.7 0 1 0 20 15.2Z"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',plus:'<path d="M12 5v14M5 12h14"/>',
  spark:'<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"/>',
  history:'<path d="M3 9h18M5 9v10m5-10v10m4-10v10m5-10v10M3 21h18M2 6l10-4 10 4H2Z"/>',
  science:'<path d="M9 3h6m-5 0v6L4 19a1.3 1.3 0 0 0 1.2 2h13.6a1.3 1.3 0 0 0 1.2-2L14 9V3M7 15h10"/>',
  literature:'<path d="M5 4h14v17l-7-4-7 4V4Zm4 4h6M9 11h6"/>',
  bookmark:'<path d="M6 3h12v18l-6-4-6 4V3Z"/>',check:'<path d="m5 12 4 4L19 6"/>',
  back:'<path d="M19 12H5m5-5-5 5 5 5"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};
const icon=(name)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.book}</svg>`;
const escapeHTML=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const main=document.getElementById('main');
const state={page:'home',filter:'전체',query:'',bookmarked:false,question:0,answers:[],selected:null,checked:false,finished:false,reviewFilter:'전체'};
const units=[
 {title:'조선의 건국과 발전',subject:'역사',description:'새로운 나라, 새로운 질서의 시작',meta:'핵심 주제 3개',status:'학습 중',color:'blue',icon:'history'},
 {title:'세포와 생명 시스템',subject:'과학',description:'작은 세포 안에 담긴 생명의 원리',meta:'가이드 준비 완료',status:'가이드 있음',color:'green',icon:'science'},
 {title:'문학의 갈래와 특성',subject:'국어',description:'작품을 이해하는 네 가지 시선',meta:'본문 입력 완료',status:'학습 준비',color:'orange',icon:'literature'}
];
const questions=[
 {topic:'조선의 건국',text:'조선이 성리학을 통치 이념으로 삼으면서 나타난 변화로 가장 적절한 것은?',choices:['불교를 중심으로 국가의 제도를 정비하였다.','유교적 가치에 따라 국가의 제도와 사회 질서를 정비하였다.','골품제를 바탕으로 관리의 승진을 제한하였다.','지방 호족에게 독자적인 군사권을 부여하였다.'],answer:1,explanation:'조선은 성리학을 통치 이념으로 삼아 유교적 원리에 따라 국가 제도와 사회 질서를 정비했습니다. 골품제는 신라의 신분 제도입니다.'},
 {topic:'통치 체제',text:'조선의 최고 교육 기관으로, 유학 교육과 인재 양성을 담당한 곳은?',choices:['집현전','성균관','승정원','의금부'],answer:1,explanation:'성균관은 조선의 최고 교육 기관이었습니다. 집현전은 학술 연구를, 승정원은 왕명의 출납을 담당했습니다.'},
 {topic:'문화와 과학',text:'세종 때 창제되어 백성이 자신의 뜻을 쉽게 표현하도록 한 문자는?',choices:['이두','향찰','훈민정음','구결'],answer:2,explanation:'세종은 백성이 자신의 뜻을 쉽게 표현할 수 있도록 훈민정음을 창제했습니다. 1443년에 창제하고 1446년에 반포했습니다.'}
];
function bookArt(){return `<div class="book-art" aria-hidden="true"><svg viewBox="0 0 300 300" fill="none"><defs><linearGradient id="cover" x1="80" y1="50" x2="240" y2="240" gradientUnits="userSpaceOnUse"><stop stop-color="#8eaccf"/><stop offset="1" stop-color="#42658e"/></linearGradient><linearGradient id="pages" x1="140" y1="40" x2="240" y2="260"><stop stop-color="#fff"/><stop offset="1" stop-color="#d7e1ed"/></linearGradient><filter id="shadow"><feGaussianBlur stdDeviation="11"/></filter></defs><circle cx="161" cy="149" r="114" stroke="#b8cce4" stroke-opacity=".5"/><circle cx="161" cy="149" r="90" stroke="#b8cce4" stroke-opacity=".35"/><ellipse cx="174" cy="247" rx="67" ry="13" fill="#597da7" opacity=".22" filter="url(#shadow)"/><path d="m88 65 109-15 36 29v162L123 257l-35-27V65Z" fill="#527299"/><path d="m97 68 101-14 26 22-102 16-25-24Z" fill="url(#pages)"/><path d="m118 87 111-16v168l-111 17V87Z" fill="url(#cover)"/><path d="m99 78 14 10v161l-14-11V78Z" fill="#6c8bb1"/><path d="m129 99 86-12M129 103l86-12" stroke="#b5cbe2" opacity=".4"/><path d="m144 145 45-7m-39 19 33-5" stroke="#e0eaf5" stroke-width="2" stroke-linecap="round"/><path d="m149 190 32-5m-34 11 37-6m-33-6v-14l14-9 15 5v14m-23 3v-12m9 11v-12m8 11v-12" stroke="#cbdcf0" stroke-width="1.4"/><path d="m199 55 11 10v51l-6-4-5 6V55Z" fill="#d5af7f"/><circle cx="62" cy="146" r="4" fill="#a9c0dd"/><path d="M249 170v12m-6-6h12" stroke="#91accd" stroke-width="1.5"/></svg></div>`}
function intro(kicker,title,subtitle,action=''){return `<div class="page-intro"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${action}</div>`}
function home(){return `${intro('YOUR LEARNING SPACE','오늘도, 한 걸음 더.','어제의 배움을 이어 오늘의 이해로.',`<button class="button secondary" data-action="new-unit">${icon('plus')} 새 단원</button>`)}
 <div class="home-top"><section class="panel hero"><div class="hero-copy"><span class="eyebrow">이어서 학습하기</span><h2>조선의 건국과 발전</h2><p>새로운 나라가 세워지는 과정을<br>차근차근 이해해 보세요.</p><a class="button primary" href="#guide">학습 이어가기 ${icon('arrow')}</a><div class="hero-progress"><div class="track" aria-hidden="true"><span style="width:50%"></span></div><span>가이드 2 / 4 읽음</span></div></div>${bookArt()}</section>
 <section class="panel today"><div class="section-heading"><h2>차곡차곡 쌓인 배움</h2><span class="today-label">이번 주 · 예시</span></div><div class="today-stats"><div><div class="stat-value">24<small>문제</small></div><p class="stat-label">풀어본 문제</p></div><div><div class="stat-value">3<small>일</small></div><p class="stat-label">학습한 날</p></div></div><div class="today-tip">${icon('spark')}<div><strong>짧게 복습해도 오래 남아요.</strong><p>헷갈렸던 개념을 한 번 더 살펴보세요.</p><a class="text-link" href="#review">복습하러 가기 ${icon('arrow')}</a></div></div></section></div>
 <section class="library"><div class="section-heading"><h2>나의 단원<span class="count">${units.length}</span></h2><span class="fine">작은 배움이 모이는 곳</span></div><div class="library-tools"><div class="segmented" aria-label="과목 필터">${['전체','역사','과학','국어'].map(s=>`<button data-subject="${s}" aria-pressed="${state.filter===s}">${s}</button>`).join('')}</div><label class="search">${icon('search')}<span class="sr-only">단원 검색</span><input type="search" id="search-units" placeholder="단원 찾아보기" value="${escapeHTML(state.query)}"></label></div><div class="unit-grid" id="unit-grid">${unitCards()}</div><span class="sr-only" id="search-count" role="status"></span></section>`}
function filteredUnits(){return units.filter(u=>(state.filter==='전체'||u.subject===state.filter)&&u.title.toLowerCase().includes(state.query.toLowerCase()))}
function unitCards(){const filtered=filteredUnits();return filtered.length?filtered.map(u=>`<article class="panel unit"><div class="unit-top"><span class="subject-icon ${u.icon}">${icon(u.icon)}</span><span class="pill ${u.color}">${u.status}</span></div><p class="category">${u.subject}</p><h3>${escapeHTML(u.title)}</h3><p class="description">${u.description}</p><div class="unit-bottom"><span class="fine">${u.meta}</span>${u.subject==='역사'&&!u.custom?`<a class="text-link" href="#guide">가이드 열기 ${icon('arrow')}</a>`:`<button class="text-link" data-action="sample-unit">단원 보기 ${icon('arrow')}</button>`}</div></article>`).join(''):'<p class="panel empty-search">검색한 단원이 없어요. 다른 이름으로 찾아보세요.</p>'}
function guide(){return `<div class="breadcrumb"><a href="#home">나의 단원</a>${icon('chevron')}<span>역사</span></div>${intro('CHAPTER 01 · STUDY GUIDE','조선의 건국과 발전','흐름을 이해하면, 역사가 더 선명해져요.',`<button class="button secondary" data-action="bookmark" aria-label="가이드 저장" aria-pressed="${state.bookmarked}">${icon(state.bookmarked?'check':'bookmark')}<span>${state.bookmarked?'저장됨':'저장하기'}</span></button>`)}
 <div class="guide-layout"><aside class="guide-toc" aria-label="가이드 목차"><span class="eyebrow">이 단원의 흐름</span><a href="#overview" data-scroll="overview" aria-current="location"><span>01</span> 한눈에 보기</a><a href="#concepts" data-scroll="concepts"><span>02</span> 핵심 개념</a><a href="#timeline" data-scroll="timeline"><span>03</span> 시대의 흐름</a><a href="#remember" data-scroll="remember"><span>04</span> 기억할 한 문장</a><p class="toc-note">${icon('clock')} 약 5분 분량<br>나의 속도로 읽어보세요.</p></aside>
 <article class="panel reading"><section id="overview"><span class="reading-kicker">큰 흐름부터 살펴보기</span><h2>새로운 나라,<br>새로운 질서의 시작.</h2><p class="lead">고려 말의 혼란 속에서 이성계와 신진 사대부는 새로운 국가를 구상했습니다. 조선의 건국은 왕조의 교체와 함께, 성리학을 바탕으로 사회의 기준을 다시 세우는 출발점이었습니다.</p></section>
 <section class="reading-section" id="concepts"><h3>이 세 가지를 연결해 보세요.</h3><div class="concept"><strong>01 &nbsp; 신진 사대부</strong><p>성리학을 공부하고 과거를 통해 관직에 진출한 세력입니다. 고려 말 사회의 문제를 비판하며 개혁을 추진했습니다.</p></div><div class="concept"><strong>02 &nbsp; 성리학</strong><p>조선의 통치 이념입니다. 국가 제도와 교육, 사회 질서를 정비하는 기준이 되었습니다.</p></div><div class="concept"><strong>03 &nbsp; 중앙 집권 체제</strong><p>중앙의 통치 기구를 정비하고 지방에 수령을 파견하여 국가의 통치력을 강화했습니다.</p></div></section>
 <section class="reading-section" id="timeline"><h3>변화의 흐름을 따라가면</h3><ol class="timeline"><li><time>1388</time><div><strong>위화도 회군</strong><p>이성계가 회군을 통해 정치적 주도권을 장악합니다.</p></div></li><li><time>1392</time><div><strong>조선 건국</strong><p>이성계가 왕위에 오르며 새로운 왕조가 시작됩니다.</p></div></li><li><time>1394</time><div><strong>한양 천도</strong><p>한양으로 수도를 옮겨 새 왕조의 기반을 마련합니다.</p></div></li></ol></section>
 <section class="reading-section" id="remember"><h3>기억할 한 문장</h3><p class="note-box">조선은 성리학을 바탕으로 국가의 제도와 사회 질서를 새롭게 정비한 나라입니다.</p></section><details class="source"><summary>학습 본문 확인하기</summary><blockquote>조선은 성리학을 통치 이념으로 삼았다. 중앙 통치 기구를 정비하고 지방에 수령을 파견하였다. 성균관에서는 유학을 교육하고 인재를 길렀다.</blockquote><p class="fine">화면 체험을 위해 작성한 예시 본문입니다.</p></details></article>
 <aside class="panel guide-aside"><div class="aside-icon">${icon('spark')}</div><h3>이해한 만큼, 확인해요.</h3><p>핵심 개념을 담은 짧은 퀴즈로 배운 내용을 떠올려 보세요.</p><a class="button primary" href="#quiz">퀴즈 풀기 ${icon('arrow')}</a><p class="fine" style="margin-top:12px;text-align:center">예시 3문제 · 약 2분</p></aside></div>`}
function quiz(){if(state.finished)return quizResult();const q=questions[state.question];return `<div class="quiz-layout"><div class="quiz-top"><a class="text-link" href="#guide">${icon('back')} 가이드로</a><span class="quiz-context">역사 <span aria-hidden="true">/</span> 조선의 건국과 발전</span></div><div class="quiz-progress"><span>하나씩, 차근차근 풀어보세요.</span><strong>${state.question+1} / ${questions.length}</strong></div><div class="track quiz-track" role="progressbar" aria-label="완료한 문제" aria-valuemin="0" aria-valuemax="3" aria-valuenow="${state.answers.length}"><span style="width:${state.answers.length/3*100}%"></span></div>
 <section class="panel quiz-card"><div class="quiz-heading"><span class="question-number">QUESTION 0${state.question+1}</span><span class="pill">객관식</span><span class="pill blue">${q.topic}</span></div><h1 id="question-title">${q.text}</h1><p class="question-note">가장 적절한 답 하나를 선택해 주세요.</p><fieldset class="choices" aria-labelledby="question-title">${q.choices.map((c,i)=>`<label class="choice ${state.checked&&i===q.answer?'correct':state.checked&&i===state.selected?'incorrect':''}"><input type="radio" name="answer" value="${i}" ${state.selected===i?'checked':''} ${state.checked?'disabled':''}><span>${c}</span>${state.checked&&(i===q.answer||i===state.selected)?`<span class="choice-status">${i===q.answer?'✓ 정답':'내 답'}</span>`:''}</label>`).join('')}</fieldset>
 ${state.checked?`<div class="feedback ${state.selected===q.answer?'':'wrong'}" tabindex="-1" id="feedback"><h2>${state.selected===q.answer?'정확히 이해했어요.':'괜찮아요. 지금 다시 기억하면 돼요.'}</h2><p>${q.explanation}</p></div>`:''}<div class="quiz-actions"><span class="fine">${state.checked?'해설을 읽고 다음 단계로 넘어가세요.':'서두르지 않아도 괜찮아요.'}</span><button class="button primary" data-action="${state.checked?'next':'check'}" ${state.selected===null?'disabled':''}>${state.checked?(state.question===2?'결과 보기':'다음 문제'):'정답 확인'} ${icon('arrow')}</button></div></section><p class="quiz-footnote">직접 작성한 예시 문제입니다. 실제 학습 기록에는 반영되지 않습니다.</p></div>`}
function quizResult(){const score=state.answers.filter((a,i)=>a===questions[i].answer).length;return `<div class="quiz-layout"><section class="panel quiz-result"><div class="result-icon">${icon('check')}</div><span class="eyebrow">A LITTLE MORE UNDERSTANDING</span><h1>오늘의 이해가 한 뼘 자랐어요.</h1><div class="result-number">${score}<span> / 3</span></div><p class="muted">${score===3?'모든 문제를 맞혔어요. 배운 내용을 잘 기억하고 있네요.':'헷갈린 개념을 다시 읽으면 더 오래 기억할 수 있어요.'}</p><div class="result-actions"><a class="button primary" href="#review">복습 화면 살펴보기 ${icon('arrow')}</a><button class="button secondary" data-action="restart">다시 풀기</button></div><p class="fine" style="margin-top:20px">이 결과는 이번 체험의 점수입니다. 복습 화면은 별도의 예시 통계입니다.</p></section></div>`}
const mistakes=[{title:'성리학은 조선 사회에 어떤 영향을 주었을까?',topic:'조선의 건국',answer:'유교적 가치에 따라 국가 제도와 사회 질서를 정비했습니다.',detail:'정치와 교육, 사회 규범을 성리학이라는 하나의 기준으로 연결해 기억해 보세요.'},{title:'성균관과 집현전은 어떤 역할을 했을까?',topic:'통치 체제',answer:'성균관은 최고 교육 기관, 집현전은 학술 연구 기관입니다.',detail:'성균관은 유학 교육과 인재 양성, 집현전은 학문 연구와 정책 자문을 맡았습니다.'}];
function mistakeList(){return mistakes.filter(m=>state.reviewFilter==='전체'||m.topic===state.reviewFilter).map((m,i)=>`<details><summary><span class="mistake-index">0${i+1}</span><h3>${m.title}</h3><span class="pill orange">${m.topic}</span>${icon('chevron')}</summary><div class="mistake-body"><strong>${m.answer}</strong><p>${m.detail}</p><a class="text-link" href="#guide">가이드에서 다시 읽기 ${icon('arrow')}</a></div></details>`).join('')}
function review(){return `${intro('REFLECT & GROW','다시 보면, 더 오래 남아요.','헷갈렸던 부분을 발견하는 것도 배움의 한 과정이에요.',`<span class="pill">최근 학습 · 예시</span>`)}<div class="review-grid"><section class="panel review-summary"><span class="eyebrow">나의 학습 돌아보기</span><div class="score-ring" role="img" aria-label="예시 정답률 72퍼센트"><div><strong>72<span style="font-size:20px">%</span></strong><span>최근 정답률</span></div></div><h2>차근차근 이해하고 있어요.</h2><p>25문제 중 18문제를 맞혔어요.</p><div class="review-small-stats"><div><strong>25</strong><span>풀어본 문제</span></div><div><strong>7</strong><span>다시 볼 문제</span></div><div><strong>3</strong><span>학습한 주제</span></div></div></section>
 <section class="panel topics"><h2>어떤 개념이 익숙해졌을까요?</h2><div class="topic-key"><span><i></i> 학습 기록</span><span><i></i> 복습 권장 · 60% 미만</span></div>${[{name:'조선의 건국',score:50,n:8,yes:4},{name:'통치 체제',score:75,n:8,yes:6},{name:'문화와 과학',score:89,n:9,yes:8}].map(t=>`<div class="topic ${t.score<60?'weak':''}"><strong>${t.name}</strong><span class="topic-score">${t.score}%</span><div class="track" aria-hidden="true"><span style="width:${t.score}%"></span></div><small>${t.n}문제 중 ${t.yes}개 정답</small><small>${t.score<60?'복습 권장':'기록 쌓는 중'}</small></div>`).join('')}<p class="fine" style="border-top:1px solid var(--line);padding-top:14px">주제별 최근 서로 다른 문제 최대 20개 기준.<br>정답률은 학습 기록이며, 숙련도를 의미하지 않아요.</p></section></div>
 <section class="review-recommendation"><div class="recommendation-copy">${icon('spark')}<div><h2>‘조선의 건국’부터 다시 살펴볼까요?</h2><p>신진 사대부와 성리학의 관계를 연결하면 이해가 쉬워져요.</p></div></div><a class="button primary" href="#guide">핵심 개념 복습하기 ${icon('arrow')}</a></section>
 <section class="mistakes"><div class="section-heading"><h2>다시 꺼내 볼 질문<span class="count">2</span></h2><div class="segmented" aria-label="복습 주제 필터">${['전체','조선의 건국','통치 체제'].map(s=>`<button data-review-filter="${s}" aria-pressed="${state.reviewFilter===s}">${s}</button>`).join('')}</div></div><div class="mistake-list" id="mistake-list">${mistakeList()}</div><p class="fine" style="margin-top:16px">예시 오답 7개 중 대표 질문 2개를 보여드려요.</p></section>`}
const titles={home:'학습 홈',guide:'학습 가이드',quiz:'퀴즈',review:'복습'};
// One persistent selection surface travels between items, including unequal widths.
const selectionGroups = '.main-nav, .segmented, .guide-toc';
function moveSelection(group) {
  const selected = group.querySelector('[aria-current], [aria-pressed="true"]');
  if (!selected) return;
  const bounds = group.getBoundingClientRect();
  const item = selected.getBoundingClientRect();
  group.style.setProperty('--selection-x', `${item.left - bounds.left - group.clientLeft + group.scrollLeft}px`);
  group.style.setProperty('--selection-y', `${item.top - bounds.top - group.clientTop + group.scrollTop}px`);
  group.style.setProperty('--selection-width', `${item.width}px`);
  group.style.setProperty('--selection-height', `${item.height}px`);
  group.classList.add('has-indicator');
}
const selectionResize = new ResizeObserver(entries => {
  for (const {target} of entries) moveSelection(target.matches(selectionGroups) ? target : target.parentElement);
});
function syncSelections() {
  selectionResize.disconnect();
  document.querySelectorAll(selectionGroups).forEach(group => {
    moveSelection(group);
    selectionResize.observe(group);
    group.querySelectorAll('a, button').forEach(item => selectionResize.observe(item));
  });
}
function render(focus=false){main.innerHTML=({home,guide,quiz,review}[state.page]||home)();document.title=`${titles[state.page]} · 온스터디 디자인 미리보기`;document.querySelectorAll('[data-page]').forEach(a=>{if(a.dataset.page===state.page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});syncSelections();if(focus)main.focus({preventScroll:true})}
function route(){const page=location.hash.slice(1)||'home';state.page=Object.hasOwn(titles,page)?page:'home';render(true);window.scrollTo(0,0)}
window.addEventListener('hashchange',route);
document.querySelector('.skip').addEventListener('click',e=>{e.preventDefault();main.focus();main.scrollIntoView()});
let toastTimer;
function toast(message){const el=document.getElementById('announcement');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.hidden=true},5000)}
main.addEventListener('input',e=>{if(e.target.id==='search-units'){state.query=e.target.value;document.getElementById('unit-grid').innerHTML=unitCards();document.getElementById('search-count').textContent=`${filteredUnits().length}개 단원`}});
main.addEventListener('change',e=>{if(e.target.name==='answer'){state.selected=Number(e.target.value);main.querySelector('[data-action="check"]').disabled=false}});
main.addEventListener('click',e=>{const el=e.target.closest('button,a');if(!el)return;
 if(el.dataset.scroll){e.preventDefault();const toc=el.closest('.guide-toc');toc.querySelectorAll('a').forEach(a=>{if(a===el)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')});moveSelection(toc);const section=document.getElementById(el.dataset.scroll);section.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});section.tabIndex=-1;section.focus({preventScroll:true});return}
 if(el.dataset.subject){state.filter=el.dataset.subject;main.querySelectorAll('[data-subject]').forEach(b=>b.setAttribute('aria-pressed',String(b===el)));moveSelection(el.closest('.segmented'));document.getElementById('unit-grid').innerHTML=unitCards();document.getElementById('search-count').textContent=`${filteredUnits().length}개 단원`;return}
 if(el.dataset.reviewFilter){state.reviewFilter=el.dataset.reviewFilter;main.querySelectorAll('[data-review-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===el)));moveSelection(el.closest('.segmented'));document.getElementById('mistake-list').innerHTML=mistakeList();return}
 switch(el.dataset.action){
 case 'new-unit':document.getElementById('unit-dialog').showModal();break;
 case 'sample-unit':toast('현재 체험할 수 있는 가이드는 ‘조선의 건국과 발전’이에요.');break;
 case 'bookmark':state.bookmarked=!state.bookmarked;el.setAttribute('aria-pressed',String(state.bookmarked));el.innerHTML=icon(state.bookmarked?'check':'bookmark')+`<span>${state.bookmarked?'저장됨':'저장하기'}</span>`;toast(state.bookmarked?'이 미리보기에서 가이드를 저장했어요.':'가이드 저장을 해제했어요.');break;
 case 'check':if(state.selected===null||state.checked)return;state.checked=true;state.answers[state.question]=state.selected;render();document.getElementById('feedback').focus({preventScroll:true});document.getElementById('feedback').scrollIntoView({block:'nearest'});break;
 case 'next':if(!state.checked)return;if(state.question===2)state.finished=true;else{state.question++;state.checked=false;state.selected=null}render(true);window.scrollTo(0,0);break;
 case 'restart':state.question=0;state.answers=[];state.selected=null;state.checked=false;state.finished=false;render(true);break;
 }
});
const dialog=document.getElementById('unit-dialog');
document.getElementById('close-dialog').addEventListener('click',()=>dialog.close());
document.getElementById('unit-title').addEventListener('input',e=>e.target.setCustomValidity(''));
document.getElementById('unit-form').addEventListener('submit',e=>{e.preventDefault();const title=document.getElementById('unit-title').value.trim();if(!title){document.getElementById('unit-title').setCustomValidity('단원 이름을 입력해 주세요.');document.getElementById('unit-title').reportValidity();return}const subject=document.getElementById('unit-subject').value;units.push({title,subject,description:'새롭게 시작하는 나만의 배움',meta:'샘플 단원',status:'학습 준비',color:'blue',icon:subject==='역사'?'history':subject==='과학'?'science':'literature',custom:true});state.filter='전체';state.query='';dialog.close();e.target.reset();render(true);toast('샘플 단원을 추가했어요. 새로고침하면 초기화됩니다.')});
const themeButton=document.getElementById('theme-toggle');
function updateTheme(dark){document.documentElement.dataset.theme=dark?'dark':'light';themeButton.innerHTML=icon(dark?'sun':'moon');themeButton.setAttribute('aria-label',dark?'밝은 화면으로 전환':'어두운 화면으로 전환')}
themeButton.addEventListener('click',()=>updateTheme(document.documentElement.dataset.theme!=='dark'));
updateTheme(false);route();
