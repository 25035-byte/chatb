(() => {
  const messagesEl = document.getElementById('messages');
  const inputEl = document.getElementById('userInput');
  const sendBtn = document.getElementById('sendBtn');
  const progressFill = document.getElementById('progressFill');
  const progressLabel = document.getElementById('progressLabel');
  const statusText = document.getElementById('statusText');
  const botDescEl = document.getElementById('botDesc');
  const composerHintEl = document.getElementById('composerHint');
  const langSwitch = document.getElementById('langSwitch');

  const STRINGS = {
    fr: {
      title: 'chatb — Questions',
      online: 'en ligne',
      thinking: 'réflexion...',
      placeholder: 'Écris ta réponse...',
      hint: 'Entrée pour envoyer · Maj+Entrée pour un saut de ligne',
      botDesc: 'questions pour faire connaissance',
      errServer: "Oups, impossible de contacter le serveur. Vérifie qu'il est bien lancé.",
      errSend: "Erreur de connexion. Réessaie d'envoyer ta réponse.",
      errSession: "Session expirée, on recommence !"
    },
    en: {
      title: 'chatb — Questions',
      online: 'online',
      thinking: 'thinking...',
      placeholder: 'Type your answer...',
      hint: 'Enter to send · Shift+Enter for a new line',
      botDesc: 'questions to get to know you',
      errServer: 'Oops, could not reach the server. Make sure it is running.',
      errSend: 'Connection error. Try sending your answer again.',
      errSession: "Session expired, let's start over!"
    }
  };

  let lang = 'fr';
  try {
    const stored = localStorage.getItem('chatb:lang');
    if (stored === 'fr' || stored === 'en') lang = stored;
    else if ((navigator.language || '').toLowerCase().startsWith('en')) lang = 'en';
  } catch (e) {}

  function t(key) {
    return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.fr[key] || key;
  }

  let state = {
    index: 0,
    total: 5,
    answers: {},
    questions: [],
    waiting: false,
    questionStart: 0,
    timings: []
  };

  function applyStaticLang() {
    document.documentElement.lang = lang;
    document.title = t('title');
    if (botDescEl) botDescEl.textContent = `${state.total} ${t('botDesc')}`;
    if (inputEl) inputEl.placeholder = t('placeholder');
    if (composerHintEl) composerHintEl.textContent = t('hint');
    if (statusText) statusText.textContent = state.waiting ? t('thinking') : t('online');
    if (langSwitch) {
      langSwitch.querySelectorAll('button[data-lang]').forEach((b) => {
        b.classList.toggle('active', b.dataset.lang === lang);
      });
    }
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function addMessage(text, who) {
    const wrap = document.createElement('div');
    wrap.className = `msg ${who}`;
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    avatar.innerHTML = who === 'bot'
      ? '<svg viewBox="0 0 24 24" fill="none" width="16" height="16" xmlns="http://www.w3.org/2000/svg"><path d="M12 3c5 0 9 3.4 9 7.6 0 4.2-4 7.6-9 7.6-1 0-2-.1-2.9-.4L4 20l1.2-3.6C3.8 15 3 12.9 3 10.6 3 6.4 7 3 12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="8.5" cy="10.5" r="1.1" fill="currentColor"/><circle cx="12" cy="10.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="10.5" r="1.1" fill="currentColor"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" width="16" height="16" xmlns="http://www.w3.org/2000/svg"><path d="M20 21a8 8 0 0 0-16 0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.6"/></svg>';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.textContent = text;
    wrap.appendChild(avatar);
    wrap.appendChild(bubble);
    messagesEl.appendChild(wrap);
    scrollToBottom();
    return wrap;
  }

  function showTyping() {
    const wrap = document.createElement('div');
    wrap.className = 'msg bot';
    wrap.id = 'typingMsg';
    wrap.innerHTML = `
      <div class="msg-avatar">
        <svg viewBox="0 0 24 24" fill="none" width="16" height="16" xmlns="http://www.w3.org/2000/svg"><path d="M12 3c5 0 9 3.4 9 7.6 0 4.2-4 7.6-9 7.6-1 0-2-.1-2.9-.4L4 20l1.2-3.6C3.8 15 3 12.9 3 10.6 3 6.4 7 3 12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="8.5" cy="10.5" r="1.1" fill="currentColor"/><circle cx="12" cy="10.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="10.5" r="1.1" fill="currentColor"/></svg>
      </div>
      <div class="bubble"><div class="typing"><span></span><span></span><span></span></div></div>`;
    messagesEl.appendChild(wrap);
    scrollToBottom();
  }

  function hideTyping() {
    const el = document.getElementById('typingMsg');
    if (el) el.remove();
  }

  function setProgress(index, total) {
    const done = Math.min(index, total);
    progressLabel.textContent = `${done} / ${total}`;
    progressFill.style.width = `${(done / total) * 100}%`;
  }

  function setWaiting(v) {
    state.waiting = v;
    sendBtn.disabled = v;
    inputEl.disabled = v;
    statusText.textContent = v ? t('thinking') : t('online');
  }

  function autoResize() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 150) + 'px';
  }

  function botSay(text, delay) {
    return new Promise((resolve) => {
      showTyping();
      setWaiting(true);
      const ms = typeof delay === 'number' ? delay : 500 + Math.min(text.length * 8, 900);
      setTimeout(() => {
        hideTyping();
        addMessage(text, 'bot');
        setWaiting(false);
        resolve();
      }, ms);
    });
  }

  async function start() {
    messagesEl.innerHTML = '';
    try { sessionStorage.removeItem('chatb:result'); } catch (e) {}
    state = { index: 0, total: 5, answers: {}, questions: [], waiting: false, questionStart: 0, timings: [] };
    setProgress(0, 5);
    applyStaticLang();
    setWaiting(true);
    try {
      const res = await fetch(`/api/start?lang=${lang}`);
      const data = await res.json();
      state.total = data.total || 5;
      state.index = data.index || 0;
      state.questions = Array.isArray(data.questions) ? data.questions : [];
      setProgress(0, state.total);
      applyStaticLang();
      await botSay(data.message, 600);
      await botSay(data.question.text, 700);
      state.questionStart = Date.now();
      inputEl.focus();
    } catch (e) {
      hideTyping();
      addMessage(t('errServer'), 'bot');
      setWaiting(false);
    }
  }

  async function sendAnswer() {
    const text = inputEl.value.trim();
    if (!text || state.waiting) return;

    const elapsed = Date.now() - state.questionStart;
    state.timings.push(elapsed);

    addMessage(text, 'user');
    inputEl.value = '';
    autoResize();
    setWaiting(true);

    const avgResponseMs = Math.round(state.timings.reduce((a, b) => a + b, 0) / state.timings.length);
    const payload = {
      questions: state.questions,
      index: state.index,
      answer: text,
      answers: state.answers,
      meta: { avgResponseMs },
      lang
    };

    try {
      showTyping();
      const res = await fetch('/api/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      hideTyping();
      setWaiting(false);

      if (!res.ok || data.error) {
        addMessage(t('errSession'), 'bot');
        await new Promise((r) => setTimeout(r, 900));
        start();
        return;
      }

      if (data.done) {
        state.answers = data.answers || payload.answers;
        setProgress(state.total, state.total);
        await botSay(data.closing, 600);
        try {
          sessionStorage.setItem('chatb:result', JSON.stringify({
            result: data.result,
            closing: data.closing,
            answers: state.answers,
            meta: payload.meta,
            lang
          }));
        } catch (e) {}
        window.location.href = 'result.html';
      } else {
        state.answers = data.answers || state.answers;
        state.index = data.index;
        setProgress(state.index, state.total);
        await botSay(data.question.text, 650);
        state.questionStart = Date.now();
        inputEl.focus();
      }
    } catch (e) {
      hideTyping();
      addMessage(t('errSend'), 'bot');
      setWaiting(false);
    }
  }

  sendBtn.addEventListener('click', sendAnswer);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendAnswer();
    }
  });
  inputEl.addEventListener('input', autoResize);

  if (langSwitch) {
    langSwitch.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-lang]');
      if (!btn || btn.dataset.lang === lang) return;
      lang = btn.dataset.lang;
      try { localStorage.setItem('chatb:lang', lang); } catch (e) {}
      applyStaticLang();
      start();
    });
  }

  applyStaticLang();
  start();
})();
