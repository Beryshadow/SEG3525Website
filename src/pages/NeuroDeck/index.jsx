import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSharedLogic } from '../../utilities/shared';
import { useNLIModel } from '../../hooks/useNLIModel';
import { useEmbeddingModel } from '../../hooks/useEmbeddingModel';
import { TRANSLATIONS, DEFAULT_DECK } from '../../data/flashcardData';
import { cosineSimilarity } from '../../utilities/shared';


import { useNeuroSync } from './hooks/useNeuroSync';
import { useDeckManager } from './hooks/useDeckManager';
import { useStudyEngine } from './hooks/useStudyEngine';
import { SettingsView } from './components/SettingsView';
import { DashboardView } from './components/DashboardView';
import { StudyView } from './components/StudyView';
import { KnowledgeGraphView } from './components/KnowledgeGraphView';
import ConfirmModal from './components/ConfirmModal';
import { clearAIEvaluationCaches } from './hooks/useAIEvaluation';
import { getDeckThemeStyles } from './utils/helpers';
import { BrainIcon, SettingsIcon, ActivityIcon, CpuIcon, FireIcon, NetworkIcon } from './components/Icons';


const SYNC_API_BASE = import.meta.env.DEV ? 'http://localhost:3001/api/sync' : '/api/sync';

export default function NeuroDeck() {
  const [view, setView] = useState("study");
  const navigate = useNavigate();
  const location = useLocation();
  const { appTheme, theme, setTheme, toggleTheme, lang, toggleLang } = useSharedLogic([]);

  const [dialogState, setDialogState] = useState(null);

  const confirm = useCallback((options) => {
    return new Promise((resolve) => {
      setDialogState({ ...options, resolve });
    });
  }, []);

  const currentLangKey = (lang || 'EN').toUpperCase();
  const t = TRANSLATIONS[currentLangKey] || TRANSLATIONS.EN;

  const [myDecks, setMyDecks] = useState(() => {
    try {
      const savedDecks = localStorage.getItem('neurodeck-my-decks');
      const parsed = savedDecks ? JSON.parse(savedDecks) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  });

  const [loadedDeckId, setLoadedDeckId] = useState(() => {
    try {
      return localStorage.getItem('neurodeck-loaded-deck-id') || null;
    } catch (e) {
      return null;
    }
  });

  const [currentDeck, setCurrentDeck] = useState(() => {
    try {
      const savedDeck = localStorage.getItem('neurodeck-progress');
      const parsed = savedDeck ? JSON.parse(savedDeck) : null;
      // An EMPTY array is a valid state (an empty deck was loaded) — keep it,
      // otherwise loading an empty deck silently swaps in the 196-card
      // default deck. Only a missing/corrupt value falls back to the default.
      return Array.isArray(parsed) ? parsed : DEFAULT_DECK;
    } catch (e) {
      return DEFAULT_DECK;
    }
  });

  const [currentIndex, setCurrentIndex] = useState(() => {
    try {
      return parseInt(localStorage.getItem('neurodeck-current-index')) || 0;
    } catch (e) {
      return 0;
    }
  });

  const [archivedCards, setArchivedCards] = useState(() => {
    try {
      const saved = localStorage.getItem('neurodeck-archived-cards');
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  });

  const [deletedDecks, setDeletedDecks] = useState(() => {
    try {
      const saved = localStorage.getItem('neurodeck-deleted-decks');
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  });

  const [deletedCards, setDeletedCards] = useState(() => {
    try {
      const saved = localStorage.getItem('neurodeck-deleted-cards');
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-archived-cards', JSON.stringify(archivedCards));
    } catch (e) {}
  }, [archivedCards]);

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-deleted-decks', JSON.stringify(deletedDecks));
    } catch (e) {}
  }, [deletedDecks]);

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-deleted-cards', JSON.stringify(deletedCards));
    } catch (e) {}
  }, [deletedCards]);

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-my-decks', JSON.stringify(myDecks));
    } catch (e) {
      console.warn('Failed to persist neurodeck-my-decks (storage quota):', e);
    }
  }, [myDecks]);

  useEffect(() => {
    try {
      if (loadedDeckId) {
        localStorage.setItem('neurodeck-loaded-deck-id', loadedDeckId);
      } else {
        localStorage.removeItem('neurodeck-loaded-deck-id');
      }
    } catch (e) {}
  }, [loadedDeckId]);

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-progress', JSON.stringify(currentDeck));
    } catch (e) {
      console.warn('Failed to persist neurodeck-progress (storage quota):', e);
    }
  }, [currentDeck]);

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-current-index', currentIndex.toString());
    } catch (e) {}
  }, [currentIndex]);

  const [selectedModel, setSelectedModel] = useState(() => {
    return localStorage.getItem('neurodeck-ai-model') || "Xenova/nli-deberta-v3-small";
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-ai-model', selectedModel);
  }, [selectedModel]);
  
  const { model, modelStatus, backendUsed, modelError, progressPercent } = useNLIModel(selectedModel);

  const [cardOrderMode, setCardOrderMode] = useState(() => {
    return localStorage.getItem('neurodeck-card-order') || "random";
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-card-order', cardOrderMode);
  }, [cardOrderMode]);
  
  const [servingMode, setServingMode] = useState(() => {
    return localStorage.getItem('neurodeck-serving-mode') || "full";
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-serving-mode', servingMode);
  }, [servingMode]);
  
  const [selectedEmbeddingModel, setSelectedEmbeddingModel] = useState(() => {
    return localStorage.getItem('neurodeck-embedding-model') || "Xenova/all-MiniLM-L6-v2";
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-embedding-model', selectedEmbeddingModel);
  }, [selectedEmbeddingModel]);

  const [focusMode, setFocusMode] = useState(() => {
    try {
      const saved = localStorage.getItem('neurodeck-focus-mode');
      return saved ? JSON.parse(saved) : { active: false, focalNodeId: null, threshold: 0.85 };
    } catch (e) {
      return { active: false, focalNodeId: null, threshold: 0.85 };
    }
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-focus-mode', JSON.stringify(focusMode));
  }, [focusMode]);

  const [questionTypeSettings, setQuestionTypeSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('neurodeck-question-type-settings');
      return saved ? JSON.parse(saved) : { long: true, mcc: true, multi: true, proportional: true };
    } catch (e) {
      return { long: true, mcc: true, multi: true, proportional: true };
    }
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-question-type-settings', JSON.stringify(questionTypeSettings));
  }, [questionTypeSettings]);

  const [deckThemeEnabled, setDeckThemeEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('neurodeck-deck-theme-enabled');
      return saved !== null ? JSON.parse(saved) : true;
    } catch (e) {
      return true;
    }
  });
  useEffect(() => {
    localStorage.setItem('neurodeck-deck-theme-enabled', JSON.stringify(deckThemeEnabled));
  }, [deckThemeEnabled]);

  const { getEmbeddings, modelStatus: embeddingStatus, backendUsed: embeddingBackend, modelError: embeddingError, lastLogMessage: embeddingLogMessage, progressPercent: embeddingProgress } = useEmbeddingModel(selectedEmbeddingModel);
  const [cardEmbeddings, setCardEmbeddings] = useState({});
  const activeEmbeddingModelRef = useRef(selectedEmbeddingModel);

  const handleRecalculateGraph = () => {
    if (activeEmbeddingModelRef.current !== selectedEmbeddingModel) {
      setCardEmbeddings({});
      activeEmbeddingModelRef.current = selectedEmbeddingModel;
    }
  };

  const getCardId = useCallback((q, idx) => {
    if (q && (q.id !== undefined && q.id !== null)) return String(q.id);
    if (q && q._id) return String(q._id);
    if (q && q.question) return String(q.question);
    return `card_${idx}`;
  }, []);

  useEffect(() => {
    if (!currentDeck || currentDeck.length === 0 || !getEmbeddings || embeddingStatus !== 'ready') return;

    const missing = currentDeck.filter((q, idx) => cardEmbeddings[getCardId(q, idx)] === undefined);
    if (missing.length === 0) return;

    let isCancelled = false;

    const processBatch = async () => {
       const chunkSize = 25;
       let queue = [...missing];

       while (queue.length > 0 && !isCancelled) {
          const chunk = queue.slice(0, chunkSize);
          const texts = chunk.map((q, idx) => (q.question && typeof q.question === 'string' && q.question.trim() ? q.question : `Card ${getCardId(q, idx)}`));

          try {
             const res = await getEmbeddings(texts);
             if (isCancelled) break;

             setCardEmbeddings(prev => {
                const next = { ...prev };
                for (let i = 0; i < chunk.length; i++) {
                   const cardKey = getCardId(chunk[i], currentDeck.indexOf(chunk[i]));
                   next[cardKey] = (res && res[i]) ? res[i] : [];
                }
                return next;
             });
             activeEmbeddingModelRef.current = selectedEmbeddingModel;
          } catch (err) {
             console.error("Embedding chunk extraction failed:", err);
             if (isCancelled) break;

             setCardEmbeddings(prev => {
                const next = { ...prev };
                for (let i = 0; i < chunk.length; i++) {
                   const cardKey = getCardId(chunk[i], currentDeck.indexOf(chunk[i]));
                   if (next[cardKey] === undefined) next[cardKey] = [];
                }
                return next;
             });
          }

          queue = queue.slice(chunkSize);
       }
    };

    processBatch();

    return () => {
       isCancelled = true;
    };
  }, [currentDeck, getEmbeddings, embeddingStatus, selectedEmbeddingModel, getCardId]); 

  const [streak, setStreak] = useState(() => {
    try { return parseInt(localStorage.getItem('neurodeck-streak')) || 0; } catch (e) { return 0; }
  });

  useEffect(() => {
    try { localStorage.setItem('neurodeck-streak', streak.toString()); } catch (e) {}
  }, [streak]);

  const [toastMessage, setToastMessage] = useState("");
  const toastTimeoutRef = useRef(null);

  const showToast = useCallback((msg) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => setToastMessage(""), 4000);
  }, []);

  const {
    saveDeckToCache, overwriteDeckCache, loadDeckFromCache, deleteDeckFromCache,
    renameDeck, handleDirectDropSave, handleMoveDeck, handleBatchDeleteDecks,
    handleBatchMoveDecks, handleUpdateCards,
    handleDeleteCards, handleRestoreArchivedCard, handlePermanentDeleteArchivedCard,
    handleToggleDeckCompleted, handleExportProgress,
    handleExportWithoutProgress, handleImport, handleImportProgress
  } = useDeckManager({ myDecks, setMyDecks, currentDeck, setCurrentDeck, archivedCards, setArchivedCards, setDeletedDecks, setDeletedCards, loadedDeckId, setLoadedDeckId, streak, setStreak, showToast, confirm, t });

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (dialogState) return;
      const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isInput && archivedCards.length > 0) {
        e.preventDefault();
        handleRestoreArchivedCard(archivedCards[0].id);
        return;
      }
      if (e.key === 'Escape') {
        if (view === 'study' && focusMode?.active) {
          setFocusMode(prev => ({ ...prev, active: false }));
        } else if (view === 'study') {
          navigate('/');
        } else {
          setView('study');
        }
      } else if (e.key === 'Backspace' && !isInput) {
        if (view !== 'study') {
          setView('study');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, view, dialogState, focusMode, setFocusMode, archivedCards, handleRestoreArchivedCard]);

  const handleGoToCard = useCallback((idOrIdx) => {
    const byId = currentDeck.findIndex(c => String(c.id) === String(idOrIdx));
    const targetIdx = byId !== -1 ? byId : (typeof idOrIdx === 'number' && idOrIdx >= 0 && idOrIdx < currentDeck.length ? idOrIdx : 0);
    setCurrentIndex(targetIdx);
    setView("study");
  }, [currentDeck]);

  const handleStudySearchResults = useCallback((cardIds) => {
    if (!cardIds || cardIds.length === 0) return;
    setFocusMode({ active: true, mode: 'ids', cardIds, focalNodeId: null });
    const firstIdx = currentDeck.findIndex(c => String(c.id) === String(cardIds[0]));
    if (firstIdx !== -1) setCurrentIndex(firstIdx);
    setView("study");
  }, [currentDeck, setFocusMode]);

  const {
    computeActiveDeckPool, selectNextCard, updateCardStats, handleManualNavigation, jumpToDeterministicPriorityCard
  } = useStudyEngine({
    currentDeck, setCurrentDeck, setStreak, setCurrentIndex, currentIndex, t,
    focusMode, questionTypeSettings, cardEmbeddings, cardOrderMode,
    loadedDeckId, setMyDecks, showToast
  });

  const {
    syncCode, syncHash, setSyncCode, pairingCode, setPairingCode, isGeneratingCode, syncVersion, datasetId, handleCloudSyncDownload,
    handleConnectSyncCode, forcePushToCloud, handleGenerateSyncCode,
    handleClearCloudData, handleShareToCode, handleImportFromCode
  } = useNeuroSync({
    myDecks, setMyDecks, currentDeck, setCurrentDeck,
    archivedCards, setArchivedCards, deletedDecks, setDeletedDecks, deletedCards, setDeletedCards,
    loadedDeckId, setLoadedDeckId,
    streak, setStreak, selectedModel, setSelectedModel, cardOrderMode, setCardOrderMode,
    servingMode, setServingMode, selectedEmbeddingModel, setSelectedEmbeddingModel,
    focusMode, setFocusMode, questionTypeSettings, setQuestionTypeSettings,
    deckThemeEnabled, setDeckThemeEnabled, theme, setTheme, showToast, confirm, currentIndex, t
  });

  const handleClearAICache = useCallback(async () => {
    clearAIEvaluationCaches();
    setCardEmbeddings({});
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter(k => k.includes('transformers') || k.includes('onnx') || k.includes('huggingface'))
              .map(k => caches.delete(k))
        );
      }
    } catch(e) {}
    showToast(t.aiCacheCleared || "AI Cache & Model Embeddings Cleared!");
  }, [setCardEmbeddings, showToast, t]);

  const handleJumpToPriorityCard = useCallback(() => {
    const success = jumpToDeterministicPriorityCard();
    if (success) {
      setView('study');
      showToast(t.jumpedToPriorityCard || "Jumped to priority question!");
    } else {
      showToast(t.noQuestionsAvailable || "No questions available in active deck.");
    }
  }, [jumpToDeterministicPriorityCard, setView, showToast, t]);


  // Automatically connect if #sync= / #share= (preferred, never sent to server) or legacy ?sync= / ?share= is provided
  useEffect(() => {
    const hashStr = location.hash ? location.hash.replace(/^#/, '') : '';
    const hashParams = new URLSearchParams(hashStr);
    const queryParams = new URLSearchParams(location.search);
    const syncParam = hashParams.get('sync') || queryParams.get('sync');
    const shareParam = hashParams.get('share') || queryParams.get('share');
    if (syncParam) {
       if (syncParam.toUpperCase() !== (syncCode || '').toUpperCase()) {
           handleCloudSyncDownload(syncParam, true, true);
       }
       navigate(location.pathname, { replace: true });
    } else if (shareParam) {
       handleImportFromCode(shareParam);
       navigate(location.pathname, { replace: true });
    }
  }, [location.hash, location.search, location.pathname, navigate, syncCode, handleCloudSyncDownload, handleImportFromCode]);

  const themeClass = appTheme === 'light' ? 'light-mode' : (appTheme === 'dark' ? '' : `theme-${appTheme}`);
  const isDeckMastered = currentDeck.length > 0 && currentDeck.every(q => q.isMastered);

  const activePool = useMemo(() => computeActiveDeckPool(currentDeck), [currentDeck, computeActiveDeckPool]);
  const safeIndex = (currentIndex >= 0 && currentIndex < currentDeck.length) ? currentIndex : 0;
  const currentCard = currentDeck.length > 0 ? currentDeck[safeIndex] : null;
  const activeIndex = currentCard ? activePool.findIndex(q => q.id === currentCard.id) : -1;
  const displayIndex = Math.max(0, activeIndex);
  const displayTotal = activePool.length > 0 ? activePool.length : currentDeck.length;

  useEffect(() => {
    if (currentDeck.length > 0 && currentIndex >= currentDeck.length) {
      setCurrentIndex(Math.max(0, currentDeck.length - 1));
    }
  }, [currentDeck.length, currentIndex]);

  useEffect(() => {
    if (activePool.length > 0 && activeIndex === -1 && currentDeck.length > 0) {
      const nextIdx = selectNextCard(currentDeck);
      setCurrentIndex(nextIdx);
    }
  }, [activePool.length, activeIndex, currentDeck, selectNextCard, setCurrentIndex]);

  const [showMobileNav, setShowMobileNav] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY < 15) {
        setShowMobileNav(true);
      } else if (currentScrollY < lastScrollY.current - 5) {
        setShowMobileNav(true);
      } else if (currentScrollY > lastScrollY.current + 5) {
        setShowMobileNav(false);
      }
      lastScrollY.current = currentScrollY;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const loadedDeck = useMemo(() => {
    if (loadedDeckId) {
      return myDecks.find(d => d.id === loadedDeckId);
    }
    return null;
  }, [loadedDeckId, myDecks]);

  const activeDeckName = useMemo(() => {
    if (loadedDeck && loadedDeck.name) return loadedDeck.name;
    if (currentDeck && currentDeck.length > 0) return 'Active Deck';
    return null;
  }, [loadedDeck, currentDeck]);

  const deckThemeStyles = useMemo(() => {
    if (deckThemeEnabled && activeDeckName) {
      return getDeckThemeStyles(activeDeckName, theme);
    }
    return {};
  }, [deckThemeEnabled, activeDeckName, theme]);

  return (
    <div className={`min-h-screen relative font-sans transition-colors duration-500 ${themeClass} neurodeck-route`} style={{ ...deckThemeStyles, backgroundColor: 'var(--bg-main)', color: 'var(--text-main)' }}>
      
      <nav className={`sticky top-0 z-50 w-full px-2 sm:px-4 pt-1 sm:pt-4 mb-2 sm:mb-8 flex flex-col items-center transition-all duration-300 ${view === "study" && !showMobileNav ? "-translate-y-full opacity-0 pointer-events-none sm:translate-y-0 sm:opacity-100 sm:pointer-events-auto" : "translate-y-0 opacity-100"}`}>
        <div className="neu-panel w-full max-w-6xl px-4 py-3 sm:px-6 sm:py-4 flex flex-col sm:flex-row justify-between items-center gap-3 sm:gap-0">
          
          <div className="flex items-center space-x-3 text-[var(--accent)] font-bold text-xl cursor-pointer" onClick={() => setView("study")}>
            <BrainIcon />
            <span className="uppercase tracking-widest text-sm whitespace-nowrap">NeuroDeck</span>
          </div>

          <div className="flex flex-wrap justify-center items-center gap-2 sm:gap-3">
            
            {/* Simplified plain-language AI readiness chip (Finding 9) */}
            <div className="hidden xl:flex items-center space-x-2 text-xs px-3.5 py-2 neu-pressed text-[var(--text-muted)] relative overflow-hidden rounded-full">
              <div className="relative flex items-center space-x-2 z-10 font-bold">
                <CpuIcon />
                <span className="truncate max-w-[190px]" title={modelError || embeddingError || ''}>
                  {modelStatus === "loading" || embeddingStatus === "loading"
                    ? `${t.headerSemanticLoading || "Loading AI"} ${Math.min(progressPercent, embeddingProgress || progressPercent)}%`
                    : modelStatus === "error" || embeddingStatus === "error"
                      ? (t.engineError || "Engine Error")
                      : (t.headerSemanticReady || "Semantic search ready")}
                </span>
              </div>
              {(modelStatus === "loading" || embeddingStatus === "loading") && (
                <div className="absolute left-0 top-0 bottom-0 bg-[var(--accent)] opacity-20 transition-all" style={{ width: `${progressPercent}%` }}></div>
              )}
            </div>

            <div
              className="hidden sm:flex items-center space-x-2 neu-pressed px-3.5 py-2 rounded-full text-sm font-black cursor-help"
              title={t.streakTooltip || "Consecutive first-try correct answers. Passing a card resets the streak to zero."}
            >
              <FireIcon className={streak > 0 ? "text-orange-500" : "text-[var(--text-muted)]"} />
              <span className={streak > 0 ? "text-[var(--text-main)]" : "text-[var(--text-muted)]"}>{streak}</span>
            </div>

            {/* View navigation tabs — visible labels, active border/indicator, separated from global switches (Section 3) */}
            <div className="flex items-center gap-1.5" role="navigation" aria-label="NeuroDeck">
              {[
                { id: 'study', icon: <BrainIcon />, label: t.navStudyShort || 'Study', title: t.navStudy || 'Study' },
                { id: 'dashboard', icon: <ActivityIcon />, label: t.navDashboardShort || 'Dashboard', title: t.navDashboard || 'Dashboard' },
                { id: 'graph', icon: <NetworkIcon />, label: t.navGraphShort || 'Graph', title: t.navGraph || 'Knowledge Graph' },
                { id: 'settings', icon: <SettingsIcon />, label: t.navSettingsShort || 'Settings', title: t.navSettings || 'Settings' },
              ].map((item) => {
                const isActive = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    title={item.title}
                    className={`px-2.5 sm:px-3 py-2 flex items-center gap-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'neu-pressed text-[var(--accent)]'
                        : 'neu-btn text-[var(--text-main)]'
                    }`}
                  >
                    {item.icon}
                    <span className="hidden md:inline">{item.label}</span>
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            <span className="hidden sm:inline-block h-6 w-px bg-white/10 mx-1" aria-hidden="true" />

            {/* Global preference toggles (Language + Theme) */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLang}
                className="neu-btn w-10 h-10 flex items-center justify-center rounded-full font-black text-xs text-[var(--text-main)] uppercase"
                title={t.toggleLanguageLabel || "Toggle Language"}
                aria-label={t.toggleLanguageLabel || "Toggle Language"}
              >
                {lang === 'en' ? 'fr' : 'en'}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="neu-btn w-10 h-10 flex items-center justify-center rounded-full text-[var(--text-main)]"
                title={t.toggleThemeLabel || "Toggle Theme"}
                aria-label={t.toggleThemeLabel || "Toggle Theme"}
              >
                {theme === 'dark' ? <i className="fas fa-sun"></i> : <i className="fas fa-moon"></i>}
              </button>
            </div>

          </div>
        </div>

      </nav>

      <main className={`flex flex-col items-center ${view === "study" ? "px-2 py-1 sm:p-4 mb-4 sm:mb-12" : "p-4 mb-12"} w-full max-w-5xl mx-auto`}>
        {view === "study" && (
          <StudyView
            question={!isDeckMastered && currentDeck.length > 0 ? currentCard : null}
            currentIndex={displayIndex}
            totalCards={displayTotal}
            model={model}
            modelStatus={modelStatus}
            modelError={modelError}
            progressPercent={progressPercent}
            onComplete={(id, newScore, firstTry, skipped) => {
              const newDeck = updateCardStats(id, newScore, firstTry, skipped);
              setCurrentDeck(newDeck);
              selectNextCard(newDeck);
            }}
            onNavigate={handleManualNavigation}
            hintPref={focusMode.active ? 'strict' : 'ablation'}
            servingMode={servingMode}
            t={t}
            showToast={showToast}
            confirm={confirm}
            currentLangKey={currentLangKey}
            getEmbeddings={getEmbeddings}
            cardEmbeddings={cardEmbeddings}
            focusMode={focusMode}
            setFocusMode={setFocusMode}
          />
        )}
        
        {view === "dashboard" && (
          <DashboardView
            deck={currentDeck}
            t={t}
            onGoToCard={handleGoToCard}
            onUpdateCards={handleUpdateCards}
            onDeleteCards={handleDeleteCards}
            onStudySearchResults={handleStudySearchResults}
            cardEmbeddings={cardEmbeddings}
            getEmbeddings={getEmbeddings}
          />
        )}

        {view === "graph" && (
          <KnowledgeGraphView
            deck={currentDeck}
            myDecks={myDecks}
            cardEmbeddings={cardEmbeddings}
            t={t}
            onGoToCard={handleGoToCard}
            embeddingStatus={embeddingStatus}
            embeddingProgress={embeddingProgress}
            lastLogMessage={embeddingLogMessage}
            modelError={embeddingError}
            onRecalculate={handleRecalculateGraph}
            focusMode={focusMode}
            setFocusMode={setFocusMode}
            onStartFocusStudy={() => {
              selectNextCard(currentDeck);
              setView("study");
            }}
          />
        )}

        {view === "settings" && (
          <SettingsView
            currentDeck={currentDeck}
            onImport={handleImport}
            selectedModel={selectedModel}
            onModelChange={setSelectedModel}
            selectedEmbeddingModel={selectedEmbeddingModel}
            onEmbeddingModelChange={setSelectedEmbeddingModel}
            cardOrderMode={cardOrderMode}
            onCardOrderChange={setCardOrderMode}
            servingMode={servingMode}
            onServingModeChange={setServingMode}
            questionTypeSettings={questionTypeSettings}
            setQuestionTypeSettings={setQuestionTypeSettings}
            deckThemeEnabled={deckThemeEnabled}
            setDeckThemeEnabled={setDeckThemeEnabled}
            onExportProgress={handleExportProgress}
            onImportProgress={handleImportProgress}
            onSaveDeckToCache={saveDeckToCache}
            onOverwriteDeck={overwriteDeckCache}
            myDecks={myDecks}
            loadedDeckId={loadedDeckId}
            onLoadDeckFromCache={loadDeckFromCache}
            onDeleteDeckFromCache={deleteDeckFromCache}
            onToggleDeckCompleted={(id) => {
               setMyDecks(prev => prev.map(d => d.id === id ? { ...d, completed: !d.completed } : d));
            }}
            onRenameDeck={renameDeck}
            onDirectDropSave={handleDirectDropSave}
            onMoveDeck={handleMoveDeck}
            onBatchDeleteDecks={handleBatchDeleteDecks}
            onBatchMoveDecks={handleBatchMoveDecks}
            syncCode={syncCode}
            syncHash={syncHash}
            pairingCode={pairingCode}
            isGeneratingCode={isGeneratingCode}
            setSyncCode={setSyncCode}
            onGenerateSyncCode={handleGenerateSyncCode}
            onConnectSyncCode={handleConnectSyncCode}
            onDisconnectSyncCode={() => setSyncCode("")}
            onClearCloudData={handleClearCloudData}
            onExportWithoutProgress={handleExportWithoutProgress}
            onShareToCode={handleShareToCode}
            onImportFromCode={handleImportFromCode}
            onJumpToPriorityCard={handleJumpToPriorityCard}
            onClearAICache={handleClearAICache}
            archivedCards={archivedCards}
            onRestoreArchivedCard={handleRestoreArchivedCard}
            onPermanentDeleteArchivedCard={handlePermanentDeleteArchivedCard}
            nliStatus={modelStatus}
            evaluateNLI={model}
            embeddingStatus={embeddingStatus}
            getEmbeddings={getEmbeddings}
            t={t}
            showToast={showToast}
          />

        )}
      </main>

      <footer className={`w-full max-w-7xl mx-auto px-4 ${view === "study" ? 'hidden sm:block pt-12 pb-8 mt-12' : (syncCode ? 'pt-4 pb-4 md:pt-12 md:pb-8 mt-4 md:mt-12' : 'hidden md:block pt-12 pb-8 mt-12')} text-center lg:text-left`}>
        <div className={`neu-pressed ${syncCode ? 'p-3 md:p-6' : 'p-6'} rounded-2xl flex flex-col md:flex-row justify-between items-center gap-4 md:gap-6`}>
          <div className="hidden md:flex flex-col items-center md:items-start text-center md:text-left">
            <h3 className="font-bold text-lg text-[var(--accent)] mb-1 flex items-center gap-2">
              <span>NeuroDeck</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20 font-mono">
                v2.0
              </span>
            </h3>
            <p className="text-xs text-[var(--text-muted)] mb-0">
              <span>{t.footerCourse || "Created for the SEG3525 course"}</span> • Ryan Beland
            </p>
          </div>

          <div className="flex flex-col items-center gap-1">
            {syncCode && (
              <span className="inline-flex items-center gap-2 text-emerald-500 text-xs font-medium font-mono select-none">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                <span>{t.syncActive || "SYNC ACTIVE"}</span>
                {syncHash && <span className="opacity-80">[{syncHash}]</span>}
              </span>
            )}
            <span className="hidden md:inline text-[11px] text-[var(--text-muted)] font-medium">
              {myDecks.length} {myDecks.length === 1 ? (t.deckOne || "deck") : (t.decks || "decks")} • {currentDeck?.length || 0} {currentDeck?.length === 1 ? (t.cardOne || "card") : (t.cards || "cards")}
            </span>
          </div>

          <div className="hidden md:flex flex-col items-center md:items-end text-center md:text-right gap-1">
            <p className="text-xs text-[var(--text-muted)] mb-0">
              &copy; 2026 Université d'Ottawa / University of Ottawa.
            </p>
            <span className="text-[11px] text-[var(--text-muted)] opacity-80 font-mono">
              Mis à jour / Updated: {(() => {
                try {
                  const d = new Date(import.meta.env.VITE_BUILD_TIME);
                  return isNaN(d.getTime()) ? import.meta.env.VITE_BUILD_TIME : d.toLocaleString();
                } catch (e) { return import.meta.env.VITE_BUILD_TIME; }
              })()}
            </span>
          </div>
        </div>
      </footer>

      {toastMessage && (
         <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-[250] neu-panel px-5 py-3.5 border-l-4 border-[var(--accent)] max-w-full sm:max-w-sm flex items-center gap-3 shadow-2xl animate-fade-in">
           <i className="fas fa-info-circle text-[var(--accent)] text-xl"></i>
           <span className="text-sm font-bold text-[var(--text-main)]">{toastMessage}</span>
         </div>
      )}

      <ConfirmModal 
        dialogState={dialogState} 
        onClose={(value) => {
          if (dialogState && dialogState.resolve) {
            dialogState.resolve(value);
          }
          setDialogState(null);
        }} 
      />
    </div>
  );
}
