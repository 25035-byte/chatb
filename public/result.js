(() => {
  const resultBadge = document.getElementById('resultBadge');
  const resultIcon = document.getElementById('resultIcon');
  const resultLabel = document.getElementById('resultLabel');
  const resultScore = document.getElementById('resultScore');
  const resultVerdictText = document.getElementById('resultVerdictText');
  const reasonsList = document.getElementById('reasonsList');
  const restartBtn = document.getElementById('restartBtn');
  const restartText = document.getElementById('restartText');
  const reasonsTitle = document.getElementById('reasonsTitle');
  const botDescEl = document.getElementById('botDesc');
  const statusResult = document.getElementById('statusResult');
  const langSwitch = document.getElementById('langSwitch');

  const STRINGS = {
    fr: {
      title: 'chatb — Ton résultat',
      botDesc: 'Ton résultat personnalisé',
      reasons: 'Analyse',
      restart: 'Recommencer',
      status: 'résultat prêt',
      verdictText: {
        human: 'Ton profil semble naturel et personnel.',
        bot: 'Ton style paraît très régulier et automatisé.',
        uncertain: 'Difficile de trancher avec certitude.'
      }
    },
    en: {
      title: 'chatb — Your result',
      botDesc: 'Your personalized result',
      reasons: 'Analysis',
      restart: 'Restart',
      status: 'result ready',
      verdictText: {
        human: 'Your profile looks natural and personal.',
        bot: 'Your style seems very regular and automated.',
        uncertain: 'Hard to decide with certainty.'
      }
    }
  };

  let data = null;
  try {
    data = JSON.parse(sessionStorage.getItem('chatb:result') || 'null');
  } catch (e) {
    data = null;
  }

  if (!data || !data.result) {
    window.location.replace('index.html');
    return;
  }

  let lang = data.lang;
  if (lang !== 'fr' && lang !== 'en') {
    try {
      lang = localStorage.getItem('chatb:lang') || 'fr';
    } catch (e) {
      lang = 'fr';
    }
  }
  if (lang !== 'fr' && lang !== 'en') lang = 'fr';

  function t(key) {
    return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.fr[key] || key;
  }

  function applyStaticLang() {
    document.documentElement.lang = lang;
    document.title = t('title');
    if (botDescEl) botDescEl.textContent = t('botDesc');
    if (reasonsTitle) reasonsTitle.textContent = t('reasons');
    if (restartText) restartText.textContent = t('restart');
    if (statusResult) statusResult.textContent = t('status');
    if (langSwitch) {
      langSwitch.querySelectorAll('button[data-lang]').forEach((b) => {
        b.classList.toggle('active', b.dataset.lang === lang);
      });
    }
  }

  function render(result) {
    const v = result.verdict;
    resultBadge.className = 'result-badge ' + v;
    const icons = { human: '✨', bot: '⚙️', uncertain: '🌗' };
    resultIcon.textContent = icons[v] || '❓';
    resultLabel.textContent = result.label;
    resultScore.textContent = result.score;
    resultVerdictText.textContent = (STRINGS[lang].verdictText && STRINGS[lang].verdictText[v]) || '';

    reasonsList.innerHTML = '';
    (result.reasons || []).forEach((r) => {
      const li = document.createElement('li');
      li.textContent = r;
      reasonsList.appendChild(li);
    });
  }

  async function refreshForLang() {
    if (!data.answers) {
      render(data.result);
      return;
    }
    try {
      const res = await fetch('/api/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: data.answers, meta: data.meta, lang })
      });
      const fresh = await res.json();
      if (fresh && fresh.result) {
        data.result = fresh.result;
        data.closing = fresh.closing;
        data.lang = lang;
        render(data.result);
      }
    } catch (e) {
      render(data.result);
    }
  }

  applyStaticLang();
  render(data.result);

  if (langSwitch) {
    langSwitch.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-lang]');
      if (!btn || btn.dataset.lang === lang) return;
      lang = btn.dataset.lang;
      try { localStorage.setItem('chatb:lang', lang); } catch (e) {}
      applyStaticLang();
      await refreshForLang();
    });
  }

  restartBtn.addEventListener('click', () => {
    try { sessionStorage.removeItem('chatb:result'); } catch (e) {}
    window.location.href = 'index.html';
  });
})();
