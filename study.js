/* ============================================================
   공통 학습 엔진 (study.js)  — 모든 학습 모듈에 삽입해서 사용
   기능: ① 오답 자동 수집(복습용)  ② 음성 읽어주기(TTS)
        ③ 포인트·연속 학습일  ④ 모듈별 숙달도  ⑤ +점수 토스트
   설계 원칙: 절대 모듈 동작을 깨지 않는다(전부 try/catch, DOM 규칙만 관찰).
   ============================================================ */
(function(){
  "use strict";
  if (window.__studyEngine) return; window.__studyEngine = true;

  var KEY = "study_engine_v1";
  function load(){ try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch(e){ return {}; } }
  function save(s){ try { localStorage.setItem(KEY, JSON.stringify(s)); } catch(e){} }
  function today(){ try { return new Date().toDateString(); } catch(e){ return "x"; } }

  var S = load();
  S.xp = S.xp || 0;
  S.streak = S.streak || 0;
  S.lastDay = S.lastDay || null;
  S.todayDate = S.todayDate || null;
  S.todayCount = S.todayCount || 0;
  S.wrong = S.wrong || {};      // key -> {mod,q,opts,correct,ex,box,ts}
  S.mastery = S.mastery || {};  // modId -> {ok, total}
  S.answered = S.answered || {};// 중복 채점 방지용 key set

  function touchDay(){
    var t = today();
    if (S.todayDate !== t){
      // streak 갱신
      var y = new Date(); y.setDate(y.getDate()-1);
      if (S.lastDay === y.toDateString()) S.streak = (S.streak||0)+1;
      else if (S.lastDay !== t) S.streak = 1;
      S.lastDay = t; S.todayDate = t; S.todayCount = 0;
    }
  }

  function modId(){ return (document.title || location.pathname).slice(0,60); }

  function norm(s){ return (s||"").replace(/\s+/g," ").trim().slice(0,80); }
  function cleanText(el){ return el ? norm(el.textContent) : ""; }

  /* 질문 텍스트 추출: 클릭한 보기의 가까운 조상에서 문제를 찾음 */
  function findQuestion(optBtn){
    var node = optBtn;
    for (var up=0; up<5 && node; up++){
      node = node.parentElement;
      if(!node) break;
      var q = node.querySelector && (node.querySelector(".q") || node.querySelector(".say") || node.querySelector(".clue") || node.querySelector(".word-big") || node.querySelector(".part") || node.querySelector(".src"));
      if (q) return cleanText(q);
    }
    return "";
  }

  /* 같은 보기 그룹(형제 .opt) 컨테이너 찾기 */
  function optGroup(optBtn){
    var p = optBtn.parentElement;
    for (var up=0; up<4 && p; up++){
      var opts = p.querySelectorAll(".opt");
      if (opts.length >= 2) return p;
      p = p.parentElement;
    }
    return optBtn.parentElement;
  }

  /* ---------- 오답/정답 자동 수집 ---------- */
  document.addEventListener("click", function(ev){
    try {
      var btn = ev.target.closest ? ev.target.closest(".opt") : null;
      if (!btn) return;
      // 모듈 핸들러가 클래스를 붙인 뒤에 관찰
      setTimeout(function(){
        try {
          var group = optGroup(btn);
          if (!group) return;
          if (group.dataset && group.dataset.seDone) return; // 이미 채점함
          var isWrong = btn.classList.contains("wrong");
          var isRight = btn.classList.contains("correct");
          if (!isWrong && !isRight) return; // 아직 미채점(다른 클릭)
          if (group.dataset) group.dataset.seDone = "1";

          touchDay();
          var mid = modId();
          S.mastery[mid] = S.mastery[mid] || {ok:0,total:0};
          S.mastery[mid].total++;
          S.todayCount++;

          var qText = findQuestion(btn) || "문제";
          var key = mid + "|" + qText;

          if (isRight){
            S.xp += 10; S.mastery[mid].ok++;
            toast("+10 ⭐");
            // 이전에 오답이었다면 복습 통과 처리
            if (S.wrong[key]) delete S.wrong[key];
          } else {
            S.xp += 2;
            toast("+2 · 오답노트에 저장 📝");
            // 보기·정답·해설 수집 → 복습용
            var opts = [];
            group.querySelectorAll(".opt").forEach(function(o){ opts.push(norm(o.textContent)); });
            var correctEl = group.querySelector(".opt.correct");
            var fb = group.querySelector(".fb") || (group.parentElement && group.parentElement.querySelector(".fb"));
            S.wrong[key] = {
              mod: mid, q: qText, opts: opts,
              correct: correctEl ? norm(correctEl.textContent) : "",
              ex: fb ? norm(fb.textContent).replace(/^[⭕💡]\s*/,"") : "",
              box: 0, ts: Date.now()
            };
          }
          save(S);
          updateHud();
        } catch(e){}
      }, 30);
    } catch(e){}
  }, false);

  /* ---------- +점수 토스트 ---------- */
  var toastEl;
  function toast(msg){
    try{
      if(!toastEl){
        toastEl = document.createElement("div");
        toastEl.style.cssText = "position:fixed;left:50%;bottom:78px;transform:translateX(-50%) translateY(20px);background:#2b2b2b;color:#fff;padding:8px 16px;border-radius:20px;font-size:14px;font-weight:800;z-index:9999;opacity:0;transition:.25s;pointer-events:none;font-family:inherit;box-shadow:0 4px 14px rgba(0,0,0,.25)";
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = msg;
      toastEl.style.opacity = "1"; toastEl.style.transform="translateX(-50%) translateY(0)";
      clearTimeout(toastEl._t);
      toastEl._t = setTimeout(function(){ toastEl.style.opacity="0"; toastEl.style.transform="translateX(-50%) translateY(20px)"; }, 1400);
    }catch(e){}
  }

  /* ---------- 음성 읽어주기 (TTS) ---------- */
  var speaking = false;
  function stripEmoji(s){ return (s||"").replace(/[←-⇿⌀-➿⬀-⯿️ἀ0-ᾯF]/g,"").replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g,""); }
  function speakVisible(){
    try{
      var synth = window.speechSynthesis;
      if(!synth){ toast("이 기기는 음성 지원이 안 돼요"); return; }
      if(speaking){ synth.cancel(); speaking=false; setBtn(false); return; }
      var sec = document.querySelector("section.on") || document.querySelector("section") || document.body;
      var parts = [];
      sec.querySelectorAll("h2, .q, .easy, .sum, .clue, .say, .readbox, .kbox, p, .opt, li, .word-big, .meanline, .verseline, .story").forEach(function(el){
        if(el.offsetParent===null) return;
        var t = norm(el.innerText || el.textContent);
        if(t && t.length>1) parts.push(t);
      });
      var text = stripEmoji(parts.join(". "));
      if(!text){ toast("읽을 내용이 없어요"); return; }
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR"; u.rate = 0.95; u.pitch = 1;
      u.onend = function(){ speaking=false; setBtn(false); };
      u.onerror = function(){ speaking=false; setBtn(false); };
      synth.cancel();
      synth.speak(u); speaking=true; setBtn(true);
    }catch(e){ toast("음성 재생 오류"); }
  }
  var ttsBtn;
  function setBtn(on){ if(ttsBtn) ttsBtn.textContent = on ? "⏹️" : "🔊"; }
  function makeTTS(){
    try{
      ttsBtn = document.createElement("button");
      ttsBtn.textContent = "🔊";
      ttsBtn.setAttribute("aria-label","읽어주기");
      ttsBtn.style.cssText = "position:fixed;right:14px;bottom:16px;width:52px;height:52px;border-radius:50%;border:none;background:#2f6f4e;color:#fff;font-size:22px;z-index:9998;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer";
      ttsBtn.onclick = speakVisible;
      document.body.appendChild(ttsBtn);
      // 탭 전환/페이지 이탈 시 정지
      window.addEventListener("pagehide", function(){ try{window.speechSynthesis.cancel();}catch(e){} });
    }catch(e){}
  }

  /* ---------- 작은 HUD (포인트·연속) : 헤더가 있으면 안 겹치게 좌하단 미니 ---------- */
  var hud;
  function updateHud(){
    try{
      if(!hud){
        hud = document.createElement("div");
        hud.style.cssText = "position:fixed;left:12px;bottom:18px;background:rgba(43,43,43,.9);color:#fff;padding:5px 11px;border-radius:20px;font-size:12px;font-weight:800;z-index:9997;font-family:inherit;box-shadow:0 3px 10px rgba(0,0,0,.2)";
        document.body.appendChild(hud);
      }
      hud.innerHTML = "⭐ "+ (S.xp||0) +"　🔥 "+ (S.streak||0) +"일";
    }catch(e){}
  }

  /* ---------- 초기화 ---------- */
  function init(){
    touchDay(); save(S);
    makeTTS(); updateHud();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  // 다른 페이지(허브 등)에서 읽을 수 있도록 노출
  window.StudyEngine = {
    get: function(){ return load(); },
    KEY: KEY
  };
})();
