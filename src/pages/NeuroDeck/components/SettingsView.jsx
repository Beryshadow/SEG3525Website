import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { SaveIcon, ClockIcon, RandomIcon, SeqIcon, DownloadIcon, UploadIcon, SparklesIcon, CpuIcon, CheckIcon, EditIcon, CopyIcon, BrainIcon } from './Icons';
import { QRCodeSVG } from 'qrcode.react';

import { DEFAULT_AI_CONFIG, getStoredAIConfig } from '../hooks/useAIEvaluation';
import { getDeckHue } from '../utils/helpers';

export const SettingsView = ({
  currentDeck, onImport, selectedModel, onModelChange,
  selectedEmbeddingModel, onEmbeddingModelChange,
  cardOrderMode, onCardOrderChange,
  questionTypeSettings, setQuestionTypeSettings,
  deckThemeEnabled, setDeckThemeEnabled,
  onExportProgress, onImportProgress,
  myDecks, loadedDeckId, onSaveDeckToCache, onOverwriteDeck, onLoadDeckFromCache, 
  onDeleteDeckFromCache, onToggleDeckCompleted, onRenameDeck, onDirectDropSave,
  onMoveDeck, onBatchDeleteDecks, onBatchMoveDecks, syncCode, syncHash, pairingCode, isGeneratingCode, setSyncCode, onGenerateSyncCode, onConnectSyncCode, onDisconnectSyncCode, onClearCloudData,
  onExportWithoutProgress, onShareToCode, onImportFromCode, t, showToast, servingMode, onServingModeChange, onJumpToPriorityCard, onClearAICache,
  archivedCards = [], onRestoreArchivedCard, onPermanentDeleteArchivedCard,
  nliStatus, evaluateNLI, embeddingStatus, getEmbeddings
}) => {

  const [jsonInput, setJsonInput] = useState("");
  const [newDeckName, setNewDeckName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [inputSyncCode, setInputSyncCode] = useState(syncCode || "");
  const [importCode, setImportCode] = useState("");
  const [settingsLevel, setSettingsLevel] = useState('basic');
  const [activeTab, setActiveTab] = useState('algorithm');
  const [showStrictnessInfo, setShowStrictnessInfo] = useState(false);
  const [leniencyBias, setLeniencyBias] = useState(() => {
    try {
      const stored = localStorage.getItem('neurodeck-leniency-bias');
      return stored !== null && !isNaN(parseFloat(stored)) ? parseFloat(stored) : 0.0625;
    } catch (e) {
      return 0.0625;
    }
  });
  const [strictnessAutoAdjusted, setStrictnessAutoAdjusted] = useState(() => {
    try {
      return localStorage.getItem('neurodeck-strictness-auto-adjusted') === 'true';
    } catch (e) {
      return false;
    }
  });

  useEffect(() => {
    const syncBias = () => {
      try {
        const stored = localStorage.getItem('neurodeck-leniency-bias');
        const val = stored !== null && !isNaN(parseFloat(stored)) ? parseFloat(stored) : 0.0625;
        setLeniencyBias(val);
        setStrictnessAutoAdjusted(localStorage.getItem('neurodeck-strictness-auto-adjusted') === 'true');
      } catch (e) {}
    };
    window.addEventListener('storage', syncBias);
    return () => window.removeEventListener('storage', syncBias);
  }, []);

  const maxBias = 0.25;
  const strictnessPercent = Math.max(0, Math.min(100, Math.round((1 - (leniencyBias / maxBias)) * 100)));
  const handleStrictnessChange = (newPercent) => {
    const clamped = Math.max(0, Math.min(100, newPercent));
    const newBias = (1 - (clamped / 100)) * maxBias;
    setLeniencyBias(newBias);
    setStrictnessAutoAdjusted(false);
    try {
      localStorage.setItem('neurodeck-leniency-bias', newBias.toString());
      localStorage.removeItem('neurodeck-strictness-auto-adjusted');
      window.dispatchEvent(new Event('storage'));
    } catch (e) {}
  };
  const [shareQrCodeData, setShareQrCodeData] = useState(null);
  const [selectedDeckIds, setSelectedDeckIds] = useState(new Set());
  const [lastSelectedId, setLastSelectedId] = useState(null);
  const [targetMoveFolderId, setTargetMoveFolderId] = useState("");
  const [aiConfigState, setAiConfigState] = useState(() => getStoredAIConfig());
  const [nliTestResult, setNliTestResult] = useState({ status: 'idle', message: '', latency: null });
  const [embTestResult, setEmbTestResult] = useState({ status: 'idle', message: '', latency: null });
  const [isDebugEnabled, setIsDebugEnabled] = useState(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('neurodeck-debug') === 'true';
    } catch (e) {
      return false;
    }
  });

  const [lsItems, setLsItems] = useState([]);
  const [selectedLsKeys, setSelectedLsKeys] = useState(new Set());
  const [showLsManager, setShowLsManager] = useState(false);

  const refreshLsItems = useCallback(() => {
    try {
      const items = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('neurodeck-')) {
          const val = localStorage.getItem(key) || '';
          const bytes = new Blob([key + val]).size;
          const formattedSize = bytes > 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
          let preview = val;
          if (preview.length > 50) preview = preview.substring(0, 50) + '...';
          items.push({ key, value: val, bytes, formattedSize, preview });
        }
      }
      items.sort((a, b) => b.bytes - a.bytes);
      setLsItems(items);
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    refreshLsItems();
  }, [refreshLsItems]);

  const handleDeleteLsKey = (key) => {
    try {
      localStorage.removeItem(key);
      if (showToast) showToast(`Deleted LocalStorage key: ${key}`);
      setSelectedLsKeys(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      refreshLsItems();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteSelectedLsKeys = () => {
    if (selectedLsKeys.size === 0) return;
    try {
      selectedLsKeys.forEach(k => localStorage.removeItem(k));
      if (showToast) showToast(`Deleted ${selectedLsKeys.size} LocalStorage item(s)`);
      setSelectedLsKeys(new Set());
      refreshLsItems();
    } catch (e) {
      console.error(e);
    }
  };

  const handleBatchExport = (ids) => {
     ids.forEach(id => {
        const rootDeck = myDecks.find(d => d.id === id);
        if (!rootDeck) return;

        const getDescendants = (parentId) => {
           let children = myDecks.filter(d => d.parentId === parentId);
           let all = [...children];
           children.forEach(child => {
              all = all.concat(getDescendants(child.id));
           });
           return all;
        };

        const hierarchyDecks = [rootDeck, ...getDescendants(id)].map(d => {
           const strippedDeck = (d.deck || []).map(q => ({ ...q, score: 0, attempts: 0, isMastered: false }));
           return { ...d, deck: strippedDeck };
        });

        const blob = new Blob([JSON.stringify(hierarchyDecks, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const prefix = rootDeck.name ? rootDeck.name.replace(/[^a-z0-9]/gi, '_').toLowerCase() : 'deck';
        a.download = `${prefix}-${new Date().toISOString().split("T")[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
     });
     showToast(`Exported ${ids.length} deck(s)`);
  };
  
  useEffect(() => {
     setInputSyncCode(syncCode || "");
  }, [syncCode]);
  
  const [editingDeckId, setEditingDeckId] = useState(null);
  const [editingDeckName, setEditingDeckName] = useState("");
  
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState("all"); 
  const [sortBy, setSortBy] = useState("name");
  
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  
  const fileInputRef = useRef(null);

  useEffect(() => {
    setJsonInput(JSON.stringify(currentDeck, null, 2));
  }, [currentDeck]);

  const processedDecks = useMemo(() => {
    const deckStats = {};
    myDecks.forEach(d => {
       const total = d.deck ? d.deck.length : 0;
       const mastered = d.deck ? d.deck.filter(q => q.score >= 8 || q.isMastered).length : 0;
       const scoreSum = total > 0 ? d.deck.reduce((s, q) => s + (q.isMastered ? 10 : q.score), 0) : 0;
       deckStats[d.id] = { total, mastered, scoreSum };
    });

    const getStats = (deckId) => {
       const children = myDecks.filter(d => d.parentId === deckId);
       let t = deckStats[deckId].total;
       let m = deckStats[deckId].mastered;
       let s = deckStats[deckId].scoreSum;
       for (const child of children) {
          const childStats = getStats(child.id);
          t += childStats.t;
          m += childStats.m;
          s += childStats.s;
       }
       return { t, m, s };
    };

    let decks = myDecks.map(d => {
       const agg = getStats(d.id);
       const avgScore = agg.t > 0 ? (agg.s / agg.t) : 0;
       const progress = agg.t > 0 ? Math.round((agg.m / agg.t) * 100) : 0;
       return { ...d, totalCards: agg.t, mastered: agg.m, avgScore, progress };
    });

    decks = decks.filter(d => {
       const matchesSearch = d.name.toLowerCase().includes(searchQuery.toLowerCase());
       const matchesStatus = filterMode === 'all' || (filterMode === 'completed' ? d.progress === 100 : d.progress < 100);
       return matchesSearch && matchesStatus;
    });

    decks.sort((a, b) => {
       if (sortBy === 'name') return a.name.localeCompare(b.name);
       if (sortBy === 'score') return b.avgScore - a.avgScore;
       if (sortBy === 'progress') return b.progress - a.progress;
       return 0;
    });

    return decks;
  }, [myDecks, searchQuery, filterMode, sortBy]);

  const visualOrder = useMemo(() => {
     const order = [];
     const traverse = (decks) => {
        decks.forEach(d => {
           order.push(d.id);
           const children = processedDecks.filter(child => child.parentId === d.id);
           if (children.length > 0) traverse(children);
        });
     };
     traverse(processedDecks.filter(d => !d.parentId));
     return order;
  }, [processedDecks]);

  const AVAILABLE_MODELS = [
    { id: "Xenova/nli-deberta-v3-small", name: "DeBERTa-v3 NLI (Small)", desc: t.fastLightweight || "High-accuracy Cross-Encoder" },
    { id: "Xenova/mdeberta-v3-base-xnli-multilingual-nli-2mil7", name: "mDeBERTa-v3 Multilingual NLI", desc: "Multilingual NLI (French, English, Spanish, 15+ Languages)" },
    { id: "Xenova/nli-deberta-v3-base", name: "DeBERTa-v3 NLI (Base)", desc: t.moreAccurate || "Maximum accuracy (Slower)" },
    { id: "Xenova/nli-deberta-v3-large", name: "DeBERTa-v3 NLI (Large)", desc: t.highQuality || "Highest accuracy (Slowest)" }
  ];

  const AVAILABLE_EMBEDDING_MODELS = [
    { id: "Xenova/all-MiniLM-L6-v2", name: "MiniLM-L6-v2 (Fast)", desc: t.embeddingFast || "Very fast, lightweight (22MB)" },
    { id: "Xenova/multilingual-e5-small", name: "Multilingual E5 Small", desc: "SOTA Multilingual Embeddings (French, English, 100+ Langs)" },
    { id: "Xenova/paraphrase-multilingual-MiniLM-L12-v2", name: "Multilingual Paraphrase L12", desc: "Multilingual Paraphrase Detection (118MB)" },
    { id: "Xenova/all-MiniLM-L12-v2", name: "MiniLM-L12-v2 (Balanced)", desc: t.embeddingBalanced || "Better accuracy, slightly slower (120MB)" },
    { id: "Xenova/bge-base-en-v1.5", name: "BGE Base EN (High Quality)", desc: t.embeddingHQ || "State of the art accuracy (438MB)" }
  ];

  const handleDrop = (e, targetParentId = null) => {
    e.preventDefault();
    setIsDraggingOver(false);
    
    const files = Array.from(e.dataTransfer.files || []);
    const jsonFiles = files.filter(f => f.name.endsWith('.json'));
    
    if (jsonFiles.length > 0) {
      jsonFiles.forEach(file => {
        const name = file.name.replace('.json', '');
        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const parsed = JSON.parse(event.target.result);
            if (!Array.isArray(parsed)) throw new Error("Not a JSON array");
            
            if (parsed.length > 0 && parsed[0].deck !== undefined) {
               if (onBatchImportDecks) {
                  onBatchImportDecks(parsed, typeof targetParentId === 'string' ? targetParentId : null);
               }
            } else {
               const formattedDeck = parsed.map((q, idx) => {
                 const correctAnswersArray = q.correctAnswers || (q.correctAnswer ? [q.correctAnswer] : []);
                 return {
                   ...q,
                   correctAnswers: correctAnswersArray,
                   id: q.id || `custom-${Date.now()}-${idx}-${Math.random()}`,
                   score: 0,
                   dueTurn: 0,
                   attempts: 0,
                   isMastered: false
                 };
               });

               onDirectDropSave({
                 id: Date.now().toString() + Math.random().toString(),
                 name: name,
                 deck: formattedDeck,
                 completed: false,
                 parentId: typeof targetParentId === 'string' ? targetParentId : null
               });
            }
          } catch (err) {
            console.error("Drop import failed for file", file.name, err);
          }
        };
        reader.readAsText(file);
      });
    } else {
      const draggedData = e.dataTransfer.getData("text/plain");
      try {
         const ids = JSON.parse(draggedData);
         if (Array.isArray(ids) && onBatchMoveDecks) {
             onBatchMoveDecks(ids, typeof targetParentId === 'string' ? targetParentId : null);
             setSelectedDeckIds(new Set());
         }
      } catch (err) {
         if (draggedData && draggedData !== targetParentId && onMoveDeck) {
            onMoveDeck(draggedData, targetParentId);
         }
      }
    }
  };

  const handleCopyPrompt = () => {
    const textToCopy = t.llmPromptTemplate;
    navigator.clipboard.writeText(textToCopy).then(() => {
      showToast(t.promptCopiedBtn || "Copied!");
    }).catch(() => {
      showToast(t.clipboardFailed || "Failed to copy. Clipboard access denied.");
    });
  };

  const handleCopyLongPrompt = () => {
    const textToCopy = t.llmPromptLongTemplate;
    navigator.clipboard.writeText(textToCopy).then(() => {
      showToast(t.promptCopiedBtn || "Copied!");
    }).catch(() => {
      showToast(t.clipboardFailed || "Failed to copy. Clipboard access denied.");
    });
  };

  const handleAnkiImport = (text, filename) => {
     try {
        const lines = text.split('\n');
        const parsedDeck = [];
        
        lines.forEach((line, idx) => {
           if (!line.trim()) return;
           const separator = line.includes('\t') ? '\t' : ',';
           const row = line.split(separator); 
           if (row.length >= 2) {
              const question = row[0].replace(/^"|"$/g, '').trim();
              const answer = row[1].replace(/^"|"$/g, '').trim();
              
              if (question && answer) {
                 parsedDeck.push({
                    id: `anki-${Date.now()}-${idx}`,
                    question: question,
                    choices: [answer],
                    correctAnswers: [answer],
                    score: 0,
                    dueTurn: 0,
                    attempts: 0,
                    isMastered: false
                 });
              }
           }
        });
        
        if (parsedDeck.length > 0) {
           onDirectDropSave({
              id: Date.now().toString(),
              name: filename.replace(/\.(csv|txt)$/i, ''),
              deck: parsedDeck,
              completed: false,
              parentId: null
           });
           showToast(`Imported ${parsedDeck.length} cards from Anki`);
        } else {
           showToast("No valid cards found in Anki file");
        }
     } catch (err) {
        console.error("Anki import failed", err);
        showToast("Failed to parse Anki file");
     }
  };

  const handleAnkiExport = () => {
     if (!currentDeck || currentDeck.length === 0) {
         showToast("No deck currently loaded to export");
         return;
     }
     const csvContent = currentDeck.map(q => {
        const front = `"${q.question.replace(/"/g, '""')}"`;
        const back = `"${(q.correctAnswers?.[0] || q.correctAnswer || "").replace(/"/g, '""')}"`;
        return `${front},${back}`;
     }).join('\n');
     
     const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
     const link = document.createElement('a');
     const url = URL.createObjectURL(blob);
     link.setAttribute('href', url);
     link.setAttribute('download', `neurodeck-anki-export-${Date.now()}.csv`);
     document.body.appendChild(link);
     link.click();
     document.body.removeChild(link);
  };

  const basicNavItems = [
    { id: 'algorithm', icon: <ClockIcon />, label: t.algorithmTab || "Study & Strictness" },
    { id: 'decks', icon: <SaveIcon />, label: t.deckManagementTitle || t.myDecksTitle || "Deck Management" },
    { id: 'generator', icon: <SparklesIcon />, label: t.llmGeneratorTitle || "AI Generator" }
  ];
  const advancedNavItems = [
    { id: 'nli', icon: <CpuIcon />, label: t.aiModelTitle || "AI Models" },
    { id: 'sync', icon: <UploadIcon />, label: t.cloudSyncTitle || "Cloud Sync" },
    { id: 'backup', icon: <DownloadIcon />, label: t.dataBackup || "Data & Archive" }
  ];
  const navItems = settingsLevel === 'basic' ? basicNavItems : advancedNavItems;

  const switchSettingsLevel = (level) => {
    setSettingsLevel(level);
    setActiveTab(level === 'basic' ? 'algorithm' : 'nli');
  };

  const handleShare = async (withProgress, shareHierarchy) => {
     const code = await onShareToCode(withProgress, shareHierarchy);
     if (code) {
        setShareQrCodeData({ code, url: `${window.location.origin}${window.location.pathname}#share=${code}` });
     }
  };

  const scrollLockRef = useRef(0);

  const scrollTo = (id) => {
    setActiveTab(id);
    const el = document.getElementById(`settings-${id}`);
    if (el && window.innerWidth >= 1024) {
      scrollLockRef.current = Date.now() + 650;
      const y = el.getBoundingClientRect().top + window.pageYOffset - 100;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  // Scroll-spy on desktop (lg+) so side nav selection follows the visible settings section
  useEffect(() => {
    const sectionIds = settingsLevel === 'basic'
      ? ['algorithm', 'decks', 'generator']
      : ['nli', 'sync', 'backup'];

    let rafId = null;
    const updateActiveFromScroll = () => {
      rafId = null;
      if (window.innerWidth < 1024) return;
      if (Date.now() < scrollLockRef.current) return;

      const atBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 40);
      if (atBottom) {
        setActiveTab(sectionIds[sectionIds.length - 1]);
        return;
      }

      let current = sectionIds[0];
      for (const id of sectionIds) {
        const el = document.getElementById(`settings-${id}`);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 180) {
          current = id;
        }
      }
      setActiveTab(prev => (prev === current ? prev : current));
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateActiveFromScroll);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [settingsLevel]);

  return (
    <div className="flex flex-col lg:flex-row gap-6 sm:gap-8 w-full">
      <div className="w-full lg:w-1/4">
        <div className="sticky top-24 flex flex-col gap-3">
          {/* Basic / Advanced Split Toggle — MyPaaS segmented pill tabs */}
          <div className="pill-tabs-container w-full" role="tablist" aria-label="Settings mode">
            <button
              type="button"
              role="tab"
              aria-selected={settingsLevel === 'basic'}
              onClick={() => switchSettingsLevel('basic')}
              className={`pill-tab flex-1 uppercase tracking-widest text-xs ${settingsLevel === 'basic' ? 'active' : ''}`}
            >
              {t.settingsBasicTab || "Basic"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={settingsLevel === 'advanced'}
              onClick={() => switchSettingsLevel('advanced')}
              className={`pill-tab flex-1 uppercase tracking-widest text-xs ${settingsLevel === 'advanced' ? 'active' : ''}`}
            >
              {t.settingsAdvancedTab || "Advanced"}
            </button>
          </div>

          <nav className="flex lg:flex-col gap-3 lg:gap-3 overflow-x-auto lg:overflow-visible p-4 -m-4 scrollbar-hide">
            {navItems.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className={`neu-btn p-3.5 lg:p-4 flex-shrink-0 flex items-center gap-3 lg:gap-4 text-sm font-bold nav-item text-left lg:w-full ${activeTab === item.id ? 'active' : ''}`}
              >
                <div className="w-4 lg:w-5 text-center shrink-0">{item.icon}</div>
                <span className="uppercase tracking-widest text-[10px] xl:text-xs leading-tight whitespace-nowrap lg:whitespace-normal">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="w-full lg:w-3/4 space-y-4 sm:space-y-8">
      <div id="settings-algorithm" className={`neu-panel p-4 sm:p-8 md:p-12 ${settingsLevel === 'basic' ? (activeTab === 'algorithm' ? 'block' : 'hidden lg:block') : 'hidden'}`}>
        {/* Strictness Slider (moved from Dashboard into Settings — Finding 5) */}
        <div className="mb-8 pb-8 border-b border-white/10">
          <div className="flex items-center justify-between mb-2 gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="neurodeck-strictness-slider" className="text-sm sm:text-lg font-black text-[var(--text-main)] uppercase tracking-widest flex items-center gap-2">
                <i className="fas fa-sliders-h text-[var(--accent)]"></i>
                {t.strictness || "Strictness:"}
              </label>
              <button
                type="button"
                onClick={() => setShowStrictnessInfo(v => !v)}
                aria-expanded={showStrictnessInfo}
                aria-label={t.strictnessInfoTitle || "How strictness works"}
                title={t.strictnessInfoTitle || "How strictness works"}
                className="w-6 h-6 rounded-full neu-btn text-xs font-black text-[var(--accent)] flex items-center justify-center cursor-pointer"
              >
                ?
              </button>
            </div>
            <div className="flex items-center gap-2">
              {strictnessAutoAdjusted && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider">
                  {t.strictnessAutoAdjusted || "auto-adjusted"}
                </span>
              )}
              <span className="font-mono font-black text-base text-[var(--accent)]">
                {strictnessPercent}%
              </span>
            </div>
          </div>
          {showStrictnessInfo && (
            <p className="text-xs sm:text-sm text-[var(--text-main)] bg-white/5 border border-white/10 rounded-xl p-3 mb-3 leading-relaxed">
              {t.strictnessInfoText || "Higher strictness requires typed answers closer to the exact wording. Lower strictness accepts shorter or paraphrased answers. Adaptive grading shifts this slider slightly as you study."}
            </p>
          )}
          <input
            id="neurodeck-strictness-slider"
            type="range"
            min="0"
            max="100"
            value={strictnessPercent}
            onChange={(e) => handleStrictnessChange(parseInt(e.target.value))}
            className="w-full h-2 accent-[var(--accent)] cursor-pointer bg-black/20 rounded-full neu-flat appearance-none"
          />
          <div className="flex justify-between text-[10px] font-bold uppercase text-[var(--text-muted)] mt-1">
            <span>{t.strictnessLenient || "0% (Lenient)"}</span>
            <span>{t.strictnessStrict || "100% (Strict)"}</span>
          </div>
        </div>

        <h2 className="text-lg sm:text-2xl font-black text-[var(--text-main)] mb-4 sm:mb-8 flex items-center uppercase tracking-widest">
          <ClockIcon className="mr-2 sm:mr-4 text-[var(--accent)] text-lg sm:text-2xl" /> {t.cardDeliveryTitle || "Card Delivery Order"}
        </h2>
        <p className="text-[var(--text-muted)] font-medium mb-4 sm:mb-8 leading-relaxed text-xs sm:text-base">
          {t.cardDeliveryDesc || "Spaced repetition is always active, prioritizing unmastered cards with the lowest scores. Choose how ties are ordered:"}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {[
            { id: "random", name: t.orderRandom || "Randomised (Recommended)", icon: RandomIcon },
            { id: "sequential", name: t.orderSequential || "Sequential", icon: SeqIcon },
            { id: "semantic", name: t.orderSemantic || "Semantic Weakness Target", icon: BrainIcon }
          ].map(mode => (
            <label key={mode.id} className={`p-4 sm:p-5 rounded-xl sm:rounded-2xl cursor-pointer flex flex-col items-center justify-center text-center transition-all duration-300 ${cardOrderMode === mode.id ? "neu-pressed text-[var(--accent)]" : "neu-btn text-[var(--text-main)]"}`}>
              <input type="radio" value={mode.id} checked={cardOrderMode === mode.id} onChange={(e) => onCardOrderChange(e.target.value)} className="hidden" />
              <div className="opacity-80 text-2xl sm:text-3xl mb-3"><mode.icon /></div>
              <span className="font-black uppercase tracking-widest text-[10px] sm:text-xs leading-tight">{mode.name}</span>
            </label>
          ))}
        </div>

        <div className="mt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 p-3.5 sm:p-4 neu-pressed rounded-xl">
          <div className="flex-1">
            <span className="font-bold text-xs sm:text-sm text-[var(--text-main)] block uppercase tracking-wider">
              {t.jumpToPriorityCard || "Jump to Priority Question"}
            </span>
            <span className="text-[10px] sm:text-xs text-[var(--text-muted)] block mt-0.5">
              {t.jumpToPriorityCardDesc || "Deterministically jump to the algorithm's next priority card to easily start at the exact same spot across synced devices."}
            </span>
          </div>
          <button 
            onClick={onJumpToPriorityCard} 
            className="neu-btn px-3.5 sm:px-5 py-2.5 rounded-xl font-black text-[10px] sm:text-xs uppercase tracking-widest text-[var(--accent)] hover:text-[var(--text-main)] transition-colors flex items-center gap-2 self-stretch sm:self-auto justify-center text-center leading-snug sm:whitespace-nowrap"
          >
            <i className="fas fa-crosshairs text-xs sm:text-sm"></i>
            <span>{t.jumpToPriorityCard || "Jump to Priority Question"}</span>
          </button>
        </div>

        <div className="mt-8 border-t border-white/5 pt-8">
           <h3 className="text-sm sm:text-base font-black text-[var(--text-main)] mb-4 flex items-center uppercase tracking-widest">
             <i className="fas fa-layer-group mr-2 sm:mr-4 text-[var(--accent)]"></i> {t.servingModeLabel || "Serving Mode"}
           </h3>
           <p className="text-[var(--text-muted)] font-medium mb-4 sm:mb-8 leading-relaxed text-xs sm:text-base">
             {t.servingModeDesc || "Choose how cards are presented to you."}
           </p>
           <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
             {[
               { id: "full", name: t.servingModeFull || "Full (Type answer then choices)", icon: "fa-keyboard" },
               { id: "mcq", name: t.servingModeMCQ || "Multiple Choice Direct", icon: "fa-list-ul" },
               { id: "pass", name: t.servingModePass || "Passthrough (Answers revealed)", icon: "fa-eye" }
             ].map(mode => (
               <label key={mode.id} className={`p-4 sm:p-5 rounded-xl sm:rounded-2xl cursor-pointer flex flex-col items-center justify-center text-center transition-all duration-300 ${servingMode === mode.id ? "neu-pressed text-[var(--accent)]" : "neu-btn text-[var(--text-main)]"}`}>
                 <input type="radio" value={mode.id} checked={servingMode === mode.id} onChange={(e) => onServingModeChange(e.target.value)} className="hidden" />
                 <div className="opacity-80 text-2xl sm:text-3xl mb-3"><i className={`fas ${mode.icon}`}></i></div>
                 <span className="font-black uppercase tracking-widest text-[10px] sm:text-xs leading-tight">{mode.name}</span>
               </label>
             ))}
           </div>
        </div>

        <div className="mt-8 border-t border-white/5 pt-8">
           <h3 className="text-sm sm:text-base font-black text-[var(--text-main)] mb-4 flex items-center uppercase tracking-widest">
             <i className="fas fa-filter mr-2 sm:mr-4 text-[var(--accent)]"></i> {t.questionTypesLabel || "Question Types"}
           </h3>
           <div className="flex flex-col gap-3 sm:gap-4 mb-6">
              {[
                { id: "long", name: t.typeLong || "Long Form Questions", icon: "fa-align-left" },
                { id: "mcc", name: t.typeMcc || "Single Choice (MCC)", icon: "fa-check-circle" },
                { id: "multi", name: t.typeMulti || "Multiple Choice (Multi-MCC)", icon: "fa-check-square" }
              ].map(type => (
                <label key={type.id} className={`p-3 sm:p-4 rounded-xl cursor-pointer flex items-center justify-between text-left transition-all duration-200 ${questionTypeSettings[type.id] ? "neu-pressed text-[var(--accent)]" : "neu-btn text-[var(--text-muted)]"}`}>
                  <div className="flex items-center">
                     <i className={`fas ${type.icon} mr-3 sm:mr-4 text-lg ${questionTypeSettings[type.id] ? "text-[var(--accent)]" : "opacity-50"}`}></i>
                     <span className={`font-bold uppercase tracking-widest text-xs sm:text-sm ${questionTypeSettings[type.id] ? "text-[var(--accent)]" : ""}`}>{type.name}</span>
                  </div>
                  <input type="checkbox" checked={!!questionTypeSettings[type.id]} onChange={(e) => setQuestionTypeSettings({ ...questionTypeSettings, [type.id]: e.target.checked })} className="hidden" />
                  <div className={`w-10 h-5 rounded-full relative transition-colors ${questionTypeSettings[type.id] ? 'bg-[var(--accent)]' : 'bg-black/30'}`}>
                     <div className={`absolute top-0.5 bottom-0.5 w-4 bg-white rounded-full transition-all ${questionTypeSettings[type.id] ? 'left-5' : 'left-1'}`}></div>
                  </div>
                </label>
              ))}
           </div>

           <label className={`p-4 sm:p-5 rounded-xl cursor-pointer flex items-center justify-between text-left transition-all duration-200 ${questionTypeSettings.proportional ? "neu-pressed text-[var(--accent)]" : "neu-btn text-[var(--text-muted)]"}`}>
              <div className="flex-1 mr-4">
                 <div className={`font-black uppercase tracking-widest text-xs sm:text-sm mb-1 ${questionTypeSettings.proportional ? "text-[var(--text-main)]" : ""}`}>
                    {t.proportionalLabel || "Proportional Type Distribution"}
                 </div>
                 <div className="text-[10px] sm:text-xs font-medium opacity-70">
                    {t.proportionalDesc || "Dynamically serves questions to perfectly match the ratio of your deck (e.g. 10% long, 90% MCC) based on your lifetime answers."}
                 </div>
              </div>
              <input type="checkbox" checked={!!questionTypeSettings.proportional} onChange={(e) => setQuestionTypeSettings({ ...questionTypeSettings, proportional: e.target.checked })} className="hidden" />
              <div className={`w-12 h-6 rounded-full relative transition-colors ${questionTypeSettings.proportional ? 'bg-[var(--accent)]' : 'bg-black/30'}`}>
                 <div className={`absolute top-1 bottom-1 w-4 bg-white rounded-full transition-all ${questionTypeSettings.proportional ? 'left-7' : 'left-1'}`}></div>
              </div>
           </label>
        </div>
      </div>

      <div 
        id="settings-decks"
        className={`neu-panel p-4 sm:p-8 md:p-12 transition-all border-2 ${isDraggingOver ? 'border-[var(--accent)] bg-[var(--accent)] bg-opacity-5' : 'border-transparent'} ${settingsLevel === 'basic' ? (activeTab === 'decks' ? 'block' : 'hidden lg:block') : 'hidden'}`}
        onDragOver={(e) => { e.preventDefault(); setIsDraggingOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); setIsDraggingOver(false); }}
        onDrop={handleDrop}
        onClick={(e) => {
           if (e.target.closest('.deck-row-container') || e.target.closest('button') || e.target.closest('input')) return;
           setSelectedDeckIds(new Set());
           setLastSelectedId(null);
        }}
      >
        <div className="flex justify-between items-center mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-2xl font-black text-[var(--text-main)] flex items-center uppercase tracking-widest">
            <SaveIcon className="mr-2 sm:mr-4 text-[var(--accent)] text-lg sm:text-2xl" /> {t.deckManagementTitle || t.myDecksTitle || "Deck Management"}
          </h2>
          {isDraggingOver && (
            <span className="text-[var(--accent)] font-bold text-xs sm:text-sm animate-pulse">
              Drop JSON here to add...
            </span>
          )}
        </div>

        <div className="neu-pressed p-4 rounded-2xl mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 border border-white/5">
          <div className="flex items-center gap-3">
            <div className="w-4 h-4 rounded-full flex-shrink-0 shadow-sm transition-all" style={{ backgroundColor: deckThemeEnabled ? 'var(--accent)' : 'var(--text-muted)' }} />
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-[var(--text-main)] uppercase tracking-wider mb-0.5">
                {t.proceduralTheme || "Procedural Deck Theme"}
              </h4>
              <p className="text-[10px] sm:text-xs text-[var(--text-muted)] mb-0 leading-normal">
                {t.proceduralThemeDesc || "Dynamically change app background and accent colors based on active deck."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDeckThemeEnabled && setDeckThemeEnabled(!deckThemeEnabled)}
            className={`neu-btn px-4 py-2 text-xs font-black uppercase tracking-widest self-end sm:self-auto ${deckThemeEnabled ? 'active' : 'text-[var(--text-muted)]'}`}
          >
            {deckThemeEnabled ? (t.enabled || "ON") : (t.disabled || "OFF")}
          </button>
        </div>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
           <input
             type="text"
             value={searchQuery}
             onChange={e => setSearchQuery(e.target.value)}
             placeholder={t.searchDecksPrompt || "Search decks..."}
             className="neu-pressed px-4 py-3 rounded-xl bg-transparent text-[var(--text-main)] text-sm font-medium outline-none"
           />
           <div className="flex flex-col sm:flex-row gap-2">
             <select onChange={(e) => setFilterMode(e.target.value)} className="neu-btn flex-1 px-3 sm:px-4 py-3 rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-widest">
                <option value="all">{t.all || "All"}</option>
                <option value="completed">{t.completed || "Completed"}</option>
                <option value="in-progress">{t.inProgress || "In Progress"}</option>
             </select>
             <select onChange={(e) => setSortBy(e.target.value)} className="neu-btn flex-1 px-3 sm:px-4 py-3 rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-widest">
                <option value="name">{t.sortByName || "Sort by Name"}</option>
                <option value="score">{t.sortByAvg || "Sort by Score"}</option>
                <option value="progress">{t.sortByProgress || "Sort by Progress"}</option>
             </select>
           </div>
        </div>
        
        <div className="flex flex-wrap gap-2 sm:gap-4 mb-6 sm:mb-8">
          <input
             type="text"
             value={newDeckName}
             onChange={e => setNewDeckName(e.target.value)}
             placeholder={t.deckNamePlaceholder || "Enter deck name..."}
             className="neu-pressed flex-1 p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-transparent outline-none text-[var(--text-main)] text-xs sm:text-sm font-medium focus-within:ring-2 focus:ring-[var(--accent)] transition-all min-w-[200px]"
          />
          <button
             onClick={() => {
               if (newDeckName.trim()) {
                 onSaveDeckToCache(newDeckName.trim(), true);
                 setNewDeckName("");
               }
             }}
             disabled={!newDeckName.trim()}
             className="neu-btn px-3 sm:px-8 py-2.5 sm:py-4 font-black uppercase tracking-widest text-[var(--accent)] rounded-lg sm:rounded-2xl disabled:opacity-50 text-[10px] sm:text-sm active:scale-95 transition-all text-center sm:whitespace-nowrap"
          >
            {t.createEmptyFolderBtn || "Create Folder"}
          </button>
          
          <button
             onClick={() => {
               if (newDeckName.trim()) {
                 onSaveDeckToCache(newDeckName.trim(), false);
                 setNewDeckName("");
               }
             }}
             disabled={!newDeckName.trim()}
             className="neu-btn px-3 sm:px-8 py-2.5 sm:py-4 font-black uppercase tracking-widest text-[var(--accent)] rounded-lg sm:rounded-2xl disabled:opacity-50 text-[10px] sm:text-sm active:scale-95 transition-all text-center sm:whitespace-nowrap"
          >
            {t.saveDeckBtn || "Save as New"}
          </button>
          
          {loadedDeckId && (
            <button
               onClick={onOverwriteDeck}
               className="neu-btn px-3 sm:px-8 py-2.5 sm:py-4 font-black uppercase tracking-widest text-[color:var(--color-success)] rounded-lg sm:rounded-2xl text-[10px] sm:text-sm active:scale-95 transition-all text-center sm:whitespace-nowrap"
            >
              <i className="fas fa-sync-alt mr-2"></i> {t.overwriteDeckBtn || "Overwrite Progress"}
            </button>
          )}
        </div>

       {processedDecks && processedDecks.length > 0 ? (
          <div className="space-y-3 sm:space-y-4">
            {selectedDeckIds.size > 0 && (
              <div className="mb-4 p-4 neu-flat rounded-2xl flex flex-wrap items-center justify-between gap-4 border-l-4 border-[var(--accent)] animate-fade-in">
                 <div className="text-sm font-black text-[var(--text-main)] uppercase tracking-widest">
                   {selectedDeckIds.size} Deck(s) Selected
                 </div>
                 <div className="flex flex-wrap items-center gap-2">
                    <button
                       onClick={() => {
                          handleBatchExport(Array.from(selectedDeckIds));
                          setSelectedDeckIds(new Set());
                       }}
                       className="neu-btn px-4 py-2 text-xs font-bold uppercase tracking-widest rounded-lg text-[var(--accent)]"
                    >
                       Export
                    </button>
                    <div className="flex items-center gap-2 ml-2 border-l border-white/10 pl-4">
                       <button
                          onClick={() => {
                             if (onBatchMoveDecks) onBatchMoveDecks(Array.from(selectedDeckIds), null);
                             setSelectedDeckIds(new Set());
                          }}
                          className="neu-btn px-4 py-2 text-xs font-bold uppercase tracking-widest rounded-lg text-[color:var(--color-success)]"
                       >
                          Move to Root
                       </button>
                    </div>
                    <button
                       onClick={() => {
                          if (onBatchDeleteDecks) onBatchDeleteDecks(Array.from(selectedDeckIds));
                          setSelectedDeckIds(new Set());
                       }}
                       className="neu-btn px-4 py-2 text-xs font-bold uppercase tracking-widest rounded-lg text-[color:var(--color-danger)] ml-2"
                    >
                       Delete
                    </button>
                 </div>
              </div>
            )}
            {(() => {
               const renderDeckTree = (decksToRender, level = 0) => {
                 return decksToRender.map(d => {
                    const children = processedDecks.filter(child => child.parentId === d.id);
                    return (
                       <div key={d.id} className="flex flex-col gap-2">
                          <div 
                             draggable 
                             onDragStart={(e) => { 
                                e.stopPropagation(); 
                                if (selectedDeckIds.has(d.id)) {
                                   e.dataTransfer.setData("text/plain", JSON.stringify(Array.from(selectedDeckIds)));
                                } else {
                                   e.dataTransfer.setData("text/plain", JSON.stringify([d.id]));
                                }
                              }}
                             onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                             onDrop={(e) => {
                                e.preventDefault(); 
                                e.stopPropagation();
                                const files = Array.from(e.dataTransfer.files || []);
                                const jsonFiles = files.filter(f => f.name.endsWith('.json'));
                                if (jsonFiles.length > 0) {
                                   handleDrop(e, d.id);
                                } else {
                                   const draggedData = e.dataTransfer.getData("text/plain");
                                   try {
                                      const ids = JSON.parse(draggedData);
                                      if (Array.isArray(ids) && onBatchMoveDecks) {
                                          onBatchMoveDecks(ids, d.id);
                                          setSelectedDeckIds(new Set());
                                      }
                                   } catch (err) {
                                      if (draggedData && draggedData !== d.id && onMoveDeck) {
                                         onMoveDeck(draggedData, d.id);
                                      }
                                   }
                                }
                             }}
                             onClick={(e) => {
                                 if (e.shiftKey && lastSelectedId) {
                                    const idx1 = visualOrder.indexOf(lastSelectedId);
                                    const idx2 = visualOrder.indexOf(d.id);
                                    if (idx1 !== -1 && idx2 !== -1) {
                                       const start = Math.min(idx1, idx2);
                                       const end = Math.max(idx1, idx2);
                                       const newSet = new Set(selectedDeckIds);
                                       for (let i = start; i <= end; i++) {
                                          newSet.add(visualOrder[i]);
                                       }
                                       setSelectedDeckIds(newSet);
                                    }
                                 } else if (e.ctrlKey || e.metaKey) {
                                    const newSet = new Set(selectedDeckIds);
                                    if (newSet.has(d.id)) newSet.delete(d.id);
                                    else newSet.add(d.id);
                                    setSelectedDeckIds(newSet);
                                    setLastSelectedId(d.id);
                                 } else {
                                    onLoadDeckFromCache(d.id);
                                    setSelectedDeckIds(new Set());
                                    setLastSelectedId(d.id);
                                 }
                              }}
                             className={`deck-row-container p-3 sm:p-5 rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 transition-all cursor-pointer select-none ${selectedDeckIds.has(d.id) ? 'neu-pressed text-[var(--accent)]' : (loadedDeckId === d.id ? 'neu-pressed text-[var(--accent)]' : 'neu-btn')}`}
                             style={{ marginLeft: `${level * 1.5}rem` }}
                          >
                              <div className="flex items-center gap-3 w-full sm:flex-1 overflow-hidden">
                                <span className="w-3.5 h-3.5 rounded-full flex-shrink-0 inline-block shadow-md border border-white/20" style={{ backgroundColor: `hsl(${getDeckHue(d.name)}, 80%, 60%)` }} title={`Procedural Deck Hue: ${getDeckHue(d.name)}°`} />
                                <div className="flex-shrink-0 flex flex-col items-center gap-1 w-12">
                                   <span className="text-[10px] font-black text-[var(--accent)]">{d.progress}%</span>
                                   <div className="w-8 h-1 bg-[var(--text-muted)] opacity-20 rounded-full overflow-hidden">
                                      <div className="h-full bg-[var(--accent)]" style={{ width: `${d.progress}%` }}></div>
                                   </div>
                                </div>

                                {editingDeckId === d.id ? (
                                   <div className="flex-1 flex items-center gap-2 overflow-hidden">
                                      <input
                                         type="text"
                                         value={editingDeckName}
                                         onChange={(e) => setEditingDeckName(e.target.value)}
                                         autoFocus
                                         onClick={(e) => e.stopPropagation()}
                                         className="neu-pressed w-full px-3 py-1 rounded bg-transparent text-[var(--text-main)] text-sm font-black outline-none focus:ring-1 focus:ring-[var(--accent)]"
                                         onKeyDown={(e) => {
                                           if (e.key === 'Enter') {
                                              if (editingDeckName.trim()) onRenameDeck(d.id, editingDeckName.trim());
                                              setEditingDeckId(null);
                                           } else if (e.key === 'Escape') {
                                              setEditingDeckId(null);
                                           }
                                         }}
                                      />
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (editingDeckName.trim()) onRenameDeck(d.id, editingDeckName.trim());
                                          setEditingDeckId(null);
                                        }}
                                        className="text-[color:var(--color-success)] hover:opacity-80 p-2 flex-shrink-0"
                                      >
                                         <CheckIcon />
                                      </button>
                                   </div>
                                ) : (
                                   <div className="flex-1 flex flex-col justify-center overflow-hidden min-w-0 pr-2">
                                      <h3 
                                        onClick={(e) => { e.stopPropagation(); setEditingDeckId(d.id); setEditingDeckName(d.name); }}
                                        className="font-black text-sm sm:text-base truncate hover:text-[var(--accent)] transition-colors cursor-text group/title inline-flex items-center w-fit"
                                        title="Click to edit name"
                                      >
                                         <span className="truncate">{d.name}</span>
                                         <span className="opacity-40 md:opacity-0 group-hover/title:opacity-50 transition-opacity ml-2 flex-shrink-0 flex items-center">
                                            <EditIcon />
                                         </span>
                                      </h3>
                                      <p className="text-[9px] sm:text-xs text-[var(--text-muted)] font-medium truncate mt-0.5">
                                         {d.totalCards} {t.cardsLabel || "cards"} • Avg: {d.avgScore.toFixed(1)}/10
                                      </p>
                                   </div>
                                )}
                             </div>
                             <div className="flex items-center gap-2 w-full sm:w-auto mt-2 sm:mt-0 flex-shrink-0">
                                <button 
                                   onClick={() => onLoadDeckFromCache(d.id)} 
                                   disabled={loadedDeckId === d.id}
                                   className={`neu-btn flex-1 sm:flex-none px-3 sm:px-6 py-2 sm:py-3 text-[10px] sm:text-sm font-bold uppercase tracking-widest rounded-lg transition-colors ${loadedDeckId === d.id ? 'opacity-50 text-[var(--text-muted)]' : 'text-[color:var(--color-success)]'}`}
                                >
                                   {loadedDeckId === d.id ? (t.loadedDeck || "Loaded") : (t.loadBtn || "Load")}
                                </button>
                                <button
                                   onClick={() => {
                                     if (confirmDeleteId === d.id) {
                                       onDeleteDeckFromCache(d.id);
                                       setConfirmDeleteId(null);
                                     } else {
                                       setConfirmDeleteId(d.id);
                                       setTimeout(() => setConfirmDeleteId(null), 3000);
                                     }
                                   }}
                                   className={`neu-btn flex-1 sm:flex-none px-3 sm:px-6 py-2 sm:py-3 text-[10px] sm:text-sm font-bold uppercase tracking-widest rounded-lg transition-colors ${confirmDeleteId === d.id ? 'bg-[var(--color-danger)] text-white' : 'text-[color:var(--color-danger)]'}`}
                                >
                                   {confirmDeleteId === d.id ? (t.confirmDeleteBtn || "Sure?") : (t.deleteBtn || "Delete")}
                                </button>
                             </div>
                          </div>
                          {children.length > 0 && searchQuery === "" && (
                             <div className="flex flex-col gap-2 mt-2">
                                {renderDeckTree(children, level + 1)}
                             </div>
                          )}
                       </div>
                    );
                 });
               };
               
               const rootDecks = searchQuery !== "" ? processedDecks : processedDecks.filter(d => !d.parentId);
               return renderDeckTree(rootDecks);
            })()}
          </div>
        ) : (
          <p className="text-[var(--text-muted)] text-xs sm:text-sm font-medium text-center py-8 neu-pressed rounded-xl border border-dashed border-white/10">
             {t.noSavedDecks || "No saved decks yet. Drag and drop a .json file here to import!"}
          </p>
        )}
      </div>

      <div id="settings-generator" className={`neu-panel p-4 sm:p-8 md:p-12 flex flex-col gap-5 ${settingsLevel === 'basic' ? (activeTab === 'generator' ? 'block' : 'hidden lg:flex') : 'hidden'}`}>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-5">
          <div className="text-left">
            <h2 className="text-lg sm:text-2xl font-black text-[var(--text-main)] mb-2 flex items-center justify-start uppercase tracking-widest">
              <SparklesIcon className="mr-2 sm:mr-4 text-[var(--accent)] text-lg sm:text-2xl" /> {t.llmGeneratorTitle || "AI Deck Generator"}
            </h2>
            <ol className="text-xs sm:text-sm font-medium text-[var(--text-muted)] space-y-1.5 list-none pl-0 m-0 max-w-lg">
              <li>{t.deckGenStep1 || "1. Copy the prompt template below."}</li>
              <li>{t.deckGenStep2 || "2. Paste it with your study notes into ChatGPT, Claude, or another AI chat tool."}</li>
              <li>{t.deckGenStep3 || "3. Import the generated JSON file right here:"}</li>
            </ol>
          </div>
          <div className="flex flex-col gap-3 w-full sm:w-auto">
            <button onClick={handleCopyPrompt} className="neu-btn px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-widest flex items-center justify-center text-[var(--text-main)] text-center sm:whitespace-nowrap">
              <CopyIcon className="mr-2" /> {t.copyPromptBtn || "Copy Prompt Template"}
            </button>
            <button onClick={handleCopyLongPrompt} className="neu-btn px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-widest flex items-center justify-center text-[color:var(--color-success)] text-center sm:whitespace-nowrap">
              <CopyIcon className="mr-2" /> {t.copyLongPromptBtn || "Copy Long Prompt"}
            </button>
          </div>
        </div>
        <div className="pt-4 border-t border-white/10 flex justify-start">
          <button
            type="button"
            onClick={() => fileInputRef.current && fileInputRef.current.click()}
            className="neu-btn px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest text-[var(--accent)] flex items-center gap-2 cursor-pointer"
          >
            <DownloadIcon />
            <span>{t.importGeneratedDeckBtn || "Import Deck (JSON / CSV)"}</span>
          </button>
        </div>
      </div>

      <div id="settings-nli" className={`neu-panel p-4 sm:p-8 md:p-12 ${settingsLevel === 'advanced' ? (activeTab === 'nli' || activeTab === 'embedding' ? 'block' : 'hidden lg:block') : 'hidden'}`}>
        <h2 className="text-lg sm:text-2xl font-black text-[var(--text-main)] mb-6 sm:mb-8 flex items-center uppercase tracking-widest">
          <CpuIcon className="mr-2 sm:mr-4 text-[var(--accent)] text-lg sm:text-2xl" /> {t.aiModelTitle || "AI Models Configuration"}
        </h2>
        
        {/* NLI Cross-Encoder Selection */}
        <div className="mb-8 sm:mb-10">
          <h3 className="text-xs sm:text-sm font-black text-[var(--accent)] mb-3 uppercase tracking-widest flex items-center">
            <CpuIcon className="mr-2" /> {t.nliModelSubtitle || "NLI Cross-Encoder (Text Grading)"}
          </h3>
          <div className="flex flex-col gap-2 sm:gap-4">
            {AVAILABLE_MODELS.map((m) => (
              <label key={m.id} className={`p-4 sm:p-6 rounded-xl sm:rounded-2xl cursor-pointer flex items-center text-left transition-all duration-300 ${selectedModel === m.id ? "neu-pressed text-[var(--accent)]" : "neu-btn text-[var(--text-main)]"}`}>
                <input type="radio" name="ai-model" value={m.id} checked={selectedModel === m.id} onChange={(e) => onModelChange(e.target.value)} className="hidden" />
                <div>
                  <div className="font-black uppercase tracking-widest text-xs sm:text-base">{m.name}</div>
                  <div className="text-[9px] sm:text-xs font-medium opacity-70 mt-1">{m.desc}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Embedding Model Selection */}
        <div className="pt-6 sm:pt-8 border-t border-white/10">
          <h3 className="text-xs sm:text-sm font-black text-[var(--accent)] mb-3 uppercase tracking-widest flex items-center">
            <BrainIcon className="mr-2" /> {t.embeddingModelTitle || "Embedding Model (Semantic Focus & Graph)"}
          </h3>
          <div className="flex flex-col gap-2 sm:gap-4">
            {AVAILABLE_EMBEDDING_MODELS.map((m) => (
              <label key={m.id} className={`p-4 sm:p-6 rounded-xl sm:rounded-2xl cursor-pointer flex items-center text-left transition-all duration-300 ${selectedEmbeddingModel === m.id ? "neu-pressed text-[var(--accent)]" : "neu-btn text-[var(--text-main)]"}`}>
                <input type="radio" name="embedding-model" value={m.id} checked={selectedEmbeddingModel === m.id} onChange={(e) => onEmbeddingModelChange(e.target.value)} className="hidden" />
                <div>
                  <div className="font-black uppercase tracking-widest text-xs sm:text-base">{m.name}</div>
                  <div className="text-[9px] sm:text-xs font-medium opacity-70 mt-1">{m.desc}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Model Health & Micro-Diagnostics (NLI & Embedding Functionality Verification) */}
        <div className="pt-6 sm:pt-8 border-t border-white/10 flex flex-col gap-4">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-[var(--accent)] mb-1 uppercase tracking-widest flex items-center gap-2">
              <i className="fas fa-stethoscope text-emerald-400"></i>
              {t.modelDiagnosticsTitle || "Model Health & Micro-Diagnostics"}
            </h3>
            <p className="text-[9px] sm:text-xs text-[var(--text-muted)] font-medium leading-relaxed">
              {t.modelDiagnosticsDesc || "Run a real-time predetermined micro test on the active NLI and Embedding models to verify browser execution and measure inference latency."}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-1">
            {/* Test NLI Model Button & Indicator */}
            <div className="p-4 neu-inset rounded-xl flex flex-col justify-between gap-3">
              <div>
                <div className="flex justify-between items-center text-xs font-bold text-[var(--text-main)]">
                  <span className="flex items-center gap-1.5">
                    <i className="fas fa-brain text-purple-400"></i>
                    {t.nliInferenceEngineLabel || "NLI Inference Engine"}
                  </span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase ${nliStatus === 'ready' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'}`}>
                    {nliStatus || 'unloaded'}
                  </span>
                </div>
                {nliTestResult.message && (
                  <div className={`mt-2 p-2.5 rounded-lg text-[10px] sm:text-xs font-mono leading-relaxed border ${nliTestResult.status === 'success' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : (nliTestResult.status === 'error' ? 'bg-red-500/10 text-red-300 border-red-500/30' : 'bg-blue-500/10 text-blue-300 border-blue-500/30')}`}>
                    {nliTestResult.message}
                  </div>
                )}
              </div>

              <button
                onClick={async () => {
                  setNliTestResult({ status: 'testing', message: t.nliTestingMsg || 'Running NLI micro-test...', latency: null });
                  const t0 = performance.now();
                  try {
                    if (evaluateNLI) {
                      const res = await evaluateNLI([{
                        premise: "HTML defines the structure and content of a web page",
                        hypothesis: "HTML is used to build web page layouts and structure"
                      }]);
                      const t1 = performance.now();
                      const lat = Math.round(t1 - t0);
                      const items = res ? (Array.isArray(res[0]) ? res[0] : (Array.isArray(res) ? res : [])) : [];
                      if (items.length > 0) {
                        const ent = items.find(i => i.label?.toLowerCase().includes('entail') || i.label === 'LABEL_0')?.score || 0;
                        const contra = items.find(i => i.label?.toLowerCase().includes('contra') || i.label === 'LABEL_2')?.score || 0;
                        setNliTestResult({
                          status: 'success',
                          message: `${t.nliFunctional || '✅ NLI Functional'} — ${t.entailmentLabel || 'Entailment'}: ${(ent * 100).toFixed(1)}%, ${t.contradictionLabel || 'Contradiction'}: ${(contra * 100).toFixed(1)}% (${lat}ms)`,
                          latency: lat
                        });
                        if (showToast) showToast(`${t.nliTestPassedToast || 'NLI Test Passed'} (${lat}ms)`);
                      } else {
                        throw new Error("No output returned from NLI worker");
                      }
                    } else {
                      setNliTestResult({
                        status: 'error',
                        message: t.nliNotReady || '⚠️ NLI Model worker not loaded yet. Select an NLI model above and wait for initialization.',
                        latency: null
                      });
                    }
                  } catch(err) {
                    setNliTestResult({
                      status: 'error',
                      message: `${t.nliTestFailed || '❌ NLI Test Failed'}: ${err.message}`,
                      latency: null
                    });
                  }
                }}
                disabled={nliTestResult.status === 'testing'}
                className="neu-btn px-4 py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider rounded-lg text-purple-400 hover:text-purple-300 transition-colors flex items-center justify-center gap-2 self-stretch"
              >
                <i className={`fas fa-${nliTestResult.status === 'testing' ? 'spinner fa-spin' : 'play'}`}></i>
                <span>{t.testNliBtn || "Test NLI Model"}</span>
              </button>
            </div>

            {/* Test Embedding Model Button & Indicator */}
            <div className="p-4 neu-inset rounded-xl flex flex-col justify-between gap-3">
              <div>
                <div className="flex justify-between items-center text-xs font-bold text-[var(--text-main)]">
                  <span className="flex items-center gap-1.5">
                    <i className="fas fa-vector-square text-cyan-400"></i>
                    {t.embeddingVectorEngineLabel || "Embedding Vector Engine"}
                  </span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase ${embeddingStatus === 'ready' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'}`}>
                    {embeddingStatus || 'unloaded'}
                  </span>
                </div>
                {embTestResult.message && (
                  <div className={`mt-2 p-2.5 rounded-lg text-[10px] sm:text-xs font-mono leading-relaxed border ${embTestResult.status === 'success' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : (embTestResult.status === 'error' ? 'bg-red-500/10 text-red-300 border-red-500/30' : 'bg-blue-500/10 text-blue-300 border-blue-500/30')}`}>
                    {embTestResult.message}
                  </div>
                )}
              </div>

              <button
                onClick={async () => {
                  setEmbTestResult({ status: 'testing', message: t.embTestingMsg || 'Running Embedding micro-test...', latency: null });
                  const t0 = performance.now();
                  try {
                    if (getEmbeddings) {
                      const res = await getEmbeddings(["Process execution state in memory", "CPU process running status"]);
                      const t1 = performance.now();
                      const lat = Math.round(t1 - t0);
                      if (res && res.length >= 2 && res[0] && res[1]) {
                        const vecA = res[0];
                        const vecB = res[1];
                        let dot = 0, normA = 0, normB = 0;
                        for (let i = 0; i < vecA.length; i++) {
                          dot += vecA[i] * vecB[i];
                          normA += vecA[i] * vecA[i];
                          normB += vecB[i] * vecB[i];
                        }
                        const sim = (normA > 0 && normB > 0) ? (dot / (Math.sqrt(normA) * Math.sqrt(normB))) : 0;
                        setEmbTestResult({
                          status: 'success',
                          message: `${t.embFunctional || '✅ Embedding Functional'} — ${t.cosineSimLabel || 'Cosine Sim'}: ${sim.toFixed(4)}, ${t.dimLabel || 'Dim'}: ${vecA.length} (${lat}ms)`,
                          latency: lat
                        });
                        if (showToast) showToast(`${t.embTestPassedToast || 'Embedding Test Passed'} (${lat}ms)`);
                      } else {
                        throw new Error("No vectors returned from embedding worker");
                      }
                    } else {
                      setEmbTestResult({
                        status: 'error',
                        message: t.embNotReady || '⚠️ Embedding Model worker not loaded yet. Select an embedding model above and wait for initialization.',
                        latency: null
                      });
                    }
                  } catch(err) {
                    setEmbTestResult({
                      status: 'error',
                      message: `${t.embTestFailed || '❌ Embedding Test Failed'}: ${err.message}`,
                      latency: null
                    });
                  }
                }}
                disabled={embTestResult.status === 'testing'}
                className="neu-btn px-4 py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider rounded-lg text-cyan-400 hover:text-cyan-300 transition-colors flex items-center justify-center gap-2 self-stretch"
              >
                <i className={`fas fa-${embTestResult.status === 'testing' ? 'spinner fa-spin' : 'play'}`}></i>
                <span>{t.testEmbeddingBtn || "Test Embedding Model"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clear AI Cache & Loaded Models */}
        <div className="mt-8 sm:mt-10 pt-6 sm:pt-8 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-xs sm:text-sm font-black uppercase tracking-widest text-[var(--text-main)] flex items-center gap-2">
              <i className="fas fa-broom text-[var(--accent)]"></i>
              {t.clearAiCacheTitle || "Clear AI Cache & Loaded Models"}
            </h4>
            <p className="text-[9px] sm:text-xs text-[var(--text-muted)] font-medium mt-1 leading-relaxed max-w-md">
              {t.clearAiCacheDesc || "Purge pre-calculated graph vector embeddings, evaluation caches, and loaded neural model memory."}
            </p>
          </div>
          <button
            onClick={onClearAICache}
            className="neu-btn px-4 sm:px-6 py-2.5 sm:py-3 text-[10px] sm:text-xs font-bold uppercase tracking-widest rounded-xl text-orange-500 hover:text-red-500 transition-colors flex items-center gap-2 self-stretch sm:self-auto justify-center"
          >
            <i className="fas fa-trash-alt"></i>
            <span>{t.clearAiCacheBtn || "Clear AI Cache"}</span>
          </button>
        </div>

        {/* AI Debug Telemetry Toggle */}
        <div className="mt-6 pt-6 border-t border-white/10 flex items-center justify-between gap-4">
          <div>
            <h4 className="text-xs sm:text-sm font-black uppercase tracking-widest text-[var(--text-main)] flex items-center gap-2">
              <i className="fas fa-bug text-amber-500"></i>
              {t.debugTelemetryTitle || "AI Debug Telemetry (Frontend Panel)"}
            </h4>
            <p className="text-[9px] sm:text-xs text-[var(--text-muted)] font-medium mt-1 leading-relaxed max-w-md">
              {t.debugTelemetryDesc || "Show detailed breakdown of NLI entailment scores, stance detection, embedding similarities, and rescue rules on-screen after every answer."}
            </p>
          </div>
          <button
            onClick={() => {
              const nextVal = !isDebugEnabled;
              setIsDebugEnabled(nextVal);
              try {
                localStorage.setItem('neurodeck-debug', String(nextVal));
              } catch(e) {}
              if (onClearAICache) onClearAICache();
              if (showToast) {
                showToast(nextVal ? (t.debugEnabledToast || "AI Debug Telemetry Enabled") : (t.debugDisabledToast || "AI Debug Telemetry Disabled"));
              }
            }}
            className={`neu-btn px-4 sm:px-6 py-2.5 sm:py-3 text-[10px] sm:text-xs font-bold uppercase tracking-widest rounded-xl transition-colors flex items-center gap-2 ${isDebugEnabled ? 'text-amber-500 border border-amber-500/30 bg-amber-500/10' : 'text-[var(--text-muted)]'}`}
          >
            <i className={`fas fa-${isDebugEnabled ? 'check-circle' : 'toggle-off'}`}></i>
            <span>{isDebugEnabled ? (t.debugActive || "Debug Active") : (t.enableDebug || "Enable Debug")}</span>
          </button>
        </div>

        {/* Advanced AI Calibration Controls — tucked behind disclosure (Finding 5) */}
        <details className="mt-6 pt-6 border-t border-white/10 group">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-4 select-none">
            <div>
              <h4 className="text-xs sm:text-sm font-black uppercase tracking-widest text-[var(--text-main)] flex items-center gap-2">
                <i className="fas fa-sliders-h text-cyan-400"></i>
                {t.advancedCalibrationToggle || t.aiCalibrationTitle || "Advanced AI Threshold Calibration"}
              </h4>
              <p className="text-[9px] sm:text-xs text-[var(--text-muted)] font-medium mt-1 leading-relaxed">
                {t.aiCalibrationDesc || "Tune NLI rescue thresholds, embedding scaling exponents, and distractor margins dynamically."}
              </p>
            </div>
            <span className="text-xs text-[var(--text-muted)] font-bold uppercase tracking-wider shrink-0">
              <i className="fas fa-chevron-down group-open:rotate-180 transition-transform"></i>
            </span>
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <div className="flex justify-end">
              <button
                onClick={() => {
                  setAiConfigState(DEFAULT_AI_CONFIG);
                  try {
                    localStorage.removeItem('neurodeck-ai-config');
                  } catch(e) {}
                  if (onClearAICache) onClearAICache();
                  if (showToast) showToast(t.resetDefaultsToast || "AI Calibration Reset to Defaults");
                }}
                className="neu-btn px-3 py-1.5 text-[9px] sm:text-xs font-bold uppercase tracking-wider rounded-lg text-cyan-400 hover:text-cyan-300 transition-colors"
              >
                <i className="fas fa-undo mr-1"></i> {t.resetDefaultsBtn || "Reset"}
              </button>
            </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {/* Base Rescue Threshold */}
            <div 
              className="p-3 neu-inset rounded-xl flex flex-col gap-1.5 transition-all group"
              title={t.baseRescueThresholdTooltip || "Minimum NLI entailment score (0.40–0.95) required to grant semantic rescue credit for differently phrased answers."}
            >
              <div className="flex justify-between items-center text-[10px] sm:text-xs font-bold text-[var(--text-main)]">
                <span className="flex items-center gap-1">
                  <span>{t.baseRescueThresholdTitle || "Base Rescue Threshold"}</span>
                  <i className="fas fa-info-circle text-[9px] text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors"></i>
                </span>
                <span className="text-cyan-400 font-mono">{aiConfigState.baseRescueThreshold}</span>
              </div>
              <input
                type="range"
                min="0.40"
                max="0.95"
                step="0.01"
                value={aiConfigState.baseRescueThreshold}
                title={t.baseRescueThresholdTooltip || "Minimum NLI entailment score (0.40–0.95) required to grant semantic rescue credit for differently phrased answers."}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const updated = { ...aiConfigState, baseRescueThreshold: val };
                  setAiConfigState(updated);
                  try { localStorage.setItem('neurodeck-ai-config', JSON.stringify(updated)); } catch(err) {}
                  if (onClearAICache) onClearAICache();
                }}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <p className="text-[9px] text-[var(--text-muted)] font-medium leading-tight mt-0.5">
                {t.baseRescueThresholdTooltip || "Minimum NLI entailment score (0.40–0.95) required to grant semantic rescue credit."}
              </p>
            </div>

            {/* High Semantic Equivalence Threshold */}
            <div 
              className="p-3 neu-inset rounded-xl flex flex-col gap-1.5 transition-all group"
              title={t.equivalenceThresholdTooltip || "Threshold (0.50–0.95) above which two answers are treated as functionally identical paraphrases."}
            >
              <div className="flex justify-between items-center text-[10px] sm:text-xs font-bold text-[var(--text-main)]">
                <span className="flex items-center gap-1">
                  <span>{t.equivalenceThresholdTitle || "Semantic Equivalence"}</span>
                  <i className="fas fa-info-circle text-[9px] text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors"></i>
                </span>
                <span className="text-cyan-400 font-mono">{aiConfigState.highSemanticEquivalenceThreshold}</span>
              </div>
              <input
                type="range"
                min="0.50"
                max="0.95"
                step="0.01"
                value={aiConfigState.highSemanticEquivalenceThreshold}
                title={t.equivalenceThresholdTooltip || "Threshold (0.50–0.95) above which two answers are treated as functionally identical paraphrases."}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const updated = { ...aiConfigState, highSemanticEquivalenceThreshold: val };
                  setAiConfigState(updated);
                  try { localStorage.setItem('neurodeck-ai-config', JSON.stringify(updated)); } catch(err) {}
                  if (onClearAICache) onClearAICache();
                }}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <p className="text-[9px] text-[var(--text-muted)] font-medium leading-tight mt-0.5">
                {t.equivalenceThresholdTooltip || "Threshold (0.50–0.95) above which answers are treated as identical paraphrases."}
              </p>
            </div>

            {/* Distractor Discrimination Margin */}
            <div 
              className="p-3 neu-inset rounded-xl flex flex-col gap-1.5 transition-all group"
              title={t.distractorMarginTooltip || "Required ratio (1.5x–6.0x) by which the correct answer's score must exceed incorrect distractor choice scores."}
            >
              <div className="flex justify-between items-center text-[10px] sm:text-xs font-bold text-[var(--text-main)]">
                <span className="flex items-center gap-1">
                  <span>{t.distractorMarginTitle || "Distractor Margin"}</span>
                  <i className="fas fa-info-circle text-[9px] text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors"></i>
                </span>
                <span className="text-cyan-400 font-mono">{aiConfigState.distractorDiscriminationMargin}x</span>
              </div>
              <input
                type="range"
                min="1.5"
                max="6.0"
                step="0.1"
                value={aiConfigState.distractorDiscriminationMargin}
                title={t.distractorMarginTooltip || "Required ratio (1.5x–6.0x) by which the correct answer's score must exceed incorrect distractor choice scores."}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const updated = { ...aiConfigState, distractorDiscriminationMargin: val };
                  setAiConfigState(updated);
                  try { localStorage.setItem('neurodeck-ai-config', JSON.stringify(updated)); } catch(err) {}
                  if (onClearAICache) onClearAICache();
                }}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <p className="text-[9px] text-[var(--text-muted)] font-medium leading-tight mt-0.5">
                {t.distractorMarginTooltip || "Required ratio (1.5x–6.0x) by which correct answer must exceed distractor choices."}
              </p>
            </div>

            {/* Embedding Scaling Exponent */}
            <div 
              className="p-3 neu-inset rounded-xl flex flex-col gap-1.5 transition-all group"
              title={t.embeddingScalingTooltip || "Non-linear scaling exponent (0.50–1.00) applied to vector cosine similarity to adjust scoring sensitivity."}
            >
              <div className="flex justify-between items-center text-[10px] sm:text-xs font-bold text-[var(--text-main)]">
                <span className="flex items-center gap-1">
                  <span>{t.embeddingScalingTitle || "Embedding Exponent"}</span>
                  <i className="fas fa-info-circle text-[9px] text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors"></i>
                </span>
                <span className="text-cyan-400 font-mono">{aiConfigState.truthEmbeddingScalingExponent}</span>
              </div>
              <input
                type="range"
                min="0.50"
                max="1.00"
                step="0.05"
                value={aiConfigState.truthEmbeddingScalingExponent}
                title={t.embeddingScalingTooltip || "Non-linear scaling exponent (0.50–1.00) applied to vector cosine similarity to adjust scoring sensitivity."}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const updated = { ...aiConfigState, truthEmbeddingScalingExponent: val };
                  setAiConfigState(updated);
                  try { localStorage.setItem('neurodeck-ai-config', JSON.stringify(updated)); } catch(err) {}
                  if (onClearAICache) onClearAICache();
                }}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <p className="text-[9px] text-[var(--text-muted)] font-medium leading-tight mt-0.5">
                {t.embeddingScalingTooltip || "Non-linear scaling exponent (0.50–1.00) applied to vector cosine similarity."}
              </p>
            </div>
          </div>
          </div>
        </details>
      </div>

      <div id="settings-sync" className={`neu-panel p-4 sm:p-8 md:p-12 ${settingsLevel === 'advanced' ? (activeTab === 'sync' ? 'block' : 'hidden lg:block') : 'hidden'}`}>
        <h2 className="text-lg sm:text-2xl font-black text-[var(--text-main)] mb-4 sm:mb-8 flex items-center uppercase tracking-widest">
          <UploadIcon className="mr-2 sm:mr-4 text-[var(--accent)] text-lg sm:text-2xl" /> {t.cloudSyncTitle || "P2P Cloud Sync"}
        </h2>
        <div className="flex flex-col sm:flex-row gap-4 items-center">
          <div className="flex-1 w-full">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-[var(--text-muted)] block uppercase tracking-widest">{t.syncCodeLabel || "Sync Code:"}</label>
              {syncCode && syncHash && (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] font-mono font-bold text-xs border border-[var(--accent)]/30 animate-pulse">
                  {t.syncTokenHashLabel || "Token Hash:"} [{syncHash}]
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 mt-2">
              <input 
                type="text" 
                value={inputSyncCode} 
                onChange={e => setInputSyncCode(e.target.value)} 
                className="neu-pressed flex-1 px-4 py-3 rounded-xl bg-transparent text-[var(--text-main)] font-black outline-none uppercase min-w-[150px]"
                placeholder={t.syncCodeShortPlaceholder || "Sync or share code"}
              />
              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto">
                {syncCode && (
                  <button 
                    onClick={onDisconnectSyncCode} 
                    className="neu-btn flex-1 sm:flex-none px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-xl font-bold text-[10px] sm:text-xs uppercase text-[color:var(--color-danger)] text-center sm:whitespace-nowrap"
                  >
                    {t.stopSyncBtn || "Stop Sync"}
                  </button>
                )}
                <button 
                  onClick={() => onConnectSyncCode(inputSyncCode)}
                  disabled={!inputSyncCode}
                  className="neu-btn flex-1 sm:flex-none px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-xl font-bold text-[10px] sm:text-xs uppercase disabled:opacity-50 text-center sm:whitespace-nowrap"
                >
                  {t.connectBtn || "Connect"}
                </button>
                <button 
                  onClick={onGenerateSyncCode} 
                  disabled={isGeneratingCode}
                  className="neu-btn flex-1 sm:flex-none px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-xl font-bold text-[10px] sm:text-xs uppercase text-[color:var(--color-success)] disabled:opacity-50 text-center sm:whitespace-nowrap"
                >
                  {isGeneratingCode ? (t.generatingCode || "Generating...") : (t.generateSyncCodeBtn || "Generate sync code")}
                </button>
              </div>
            </div>
            <p className="text-[10px] text-[var(--text-muted)] mt-2">
              {syncCode ? (t?.syncDescActive || "Auto-sync is enabled. Changes will be pushed and pulled automatically in the background.") : (t?.syncDescInactive || "Enter a pairing or sync code to enable automatic cross-device sync. Pairing codes expire in 5 minutes; sync & share data expire after 3 days of inactivity.")}
            </p>
            {syncCode && (
              <div className="mt-6 flex flex-col items-center p-4 neu-pressed rounded-2xl max-w-xs mx-auto lg:mx-0">
                {pairingCode && (
                   <div className="mb-4 text-center">
                     <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)] block mb-1">{t.pairingCodeLabel || "Pairing Code (Expires in 5m)"}</span>
                     <span className="font-mono text-3xl font-black tracking-widest text-[var(--accent)]">{pairingCode}</span>
                   </div>
                )}
                <span className="text-xs font-bold uppercase tracking-widest mb-3 text-[var(--text-main)]">{t?.scanToSync || "Scan to Sync"}</span>
                <div 
                   className="bg-white p-2 rounded-xl cursor-pointer hover:opacity-80 transition-opacity"
                   title="Click to copy link"
                   onClick={() => {
                       const url = `${window.location.origin}${window.location.pathname}#sync=${pairingCode || syncCode}`;
                       navigator.clipboard.writeText(url).then(() => {
                           showToast(t.linkCopied || "Link copied to clipboard!");
                       });
                   }}
                >
                  <QRCodeSVG value={`${window.location.origin}${window.location.pathname}#sync=${pairingCode || syncCode}`} size={150} />
                </div>
              </div>
            )}
            
            <div className="mt-8 pt-8 border-t border-white/5">
              <label className="text-xs font-bold text-[color:var(--color-danger)] block mb-2 uppercase tracking-widest">{t?.dangerZone || "Danger Zone"}</label>
              <button 
                onClick={onClearCloudData} 
                className="neu-btn px-4 py-3 rounded-xl font-bold text-xs uppercase text-[color:var(--color-danger)] flex items-center justify-center"
              >
                {t?.clearCloudData || "Clear All Cloud Data (Remote Wipe)"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div id="settings-backup" className={`neu-panel p-4 sm:p-8 md:p-12 ${settingsLevel === 'advanced' ? (activeTab === 'backup' ? 'block' : 'hidden lg:block') : 'hidden'}`}>
        <h2 className="text-lg sm:text-2xl font-black text-[var(--text-main)] mb-3 sm:mb-6 flex items-center uppercase tracking-widest">
          <DownloadIcon className="mr-2 sm:mr-4 text-[var(--accent)] text-lg sm:text-2xl" /> {t.dataBackup || "Data Backup"}
        </h2>
        <p className="text-[var(--text-muted)] font-medium mb-4 sm:mb-8 leading-relaxed text-xs sm:text-base">
          {t.dataBackupDesc || "Export your progress or import a backup"}
        </p>
        <div className="mb-8">
          <label className="text-xs font-bold text-[var(--text-muted)] block mb-2 uppercase tracking-widest flex items-center">
            <UploadIcon className="mr-2" /> {t.exportShareTitle || "Export & Share"}
          </label>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-4 flex-wrap">
            <button onClick={onExportProgress} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[var(--accent)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.exportBackup || "Export JSON (With Progress)"}
            </button>
            <button onClick={onExportWithoutProgress} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[var(--accent)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.exportBackupClean || "Export JSON (Clean)"}
            </button>
            <button onClick={handleAnkiExport} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.exportAnki || "Export Anki (CSV)"}
            </button>
            <button onClick={() => handleShare(true, false)} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[color:var(--color-success)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.shareProgress || "Share Deck (With Progress)"}
            </button>
            <button onClick={() => handleShare(false, false)} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[color:var(--color-success)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.shareClean || "Share Deck (Clean)"}
            </button>
            <button onClick={() => handleShare(true, true)} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[color:var(--color-success)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.shareHierarchyProgress || "Share Hierarchy (With Progress)"}
            </button>
            <button onClick={() => handleShare(false, true)} className="neu-btn flex-1 min-w-[120px] py-2 sm:py-4 font-black uppercase tracking-wider text-[color:var(--color-success)] flex items-center justify-center text-[10px] sm:text-sm rounded-lg sm:rounded-2xl">
              {t.shareHierarchyClean || "Share Hierarchy (Clean)"}
            </button>
          </div>
          {shareQrCodeData && (
             <div className="mt-6 p-4 neu-pressed rounded-2xl max-w-sm mx-auto lg:mx-0 flex flex-col items-center">
                <div className="flex justify-between w-full items-center mb-4">
                  <span className="text-sm font-black uppercase tracking-widest text-[var(--accent)]">{t.shareCodeIs || "Share Code:"} {shareQrCodeData.code}</span>
                  <button onClick={() => setShareQrCodeData(null)} className="text-[var(--text-muted)] hover:text-white"><i className="fas fa-times"></i></button>
                </div>
                <div 
                   className="bg-white p-3 rounded-xl mb-3 cursor-pointer hover:opacity-80 transition-opacity"
                   title="Click to copy link"
                   onClick={() => {
                       navigator.clipboard.writeText(shareQrCodeData.url).then(() => {
                           showToast(t.linkCopied || "Link copied to clipboard!");
                       });
                   }}
                >
                   <QRCodeSVG value={shareQrCodeData.url} size={200} />
                </div>
                <span className="text-xs font-bold text-center text-[var(--text-muted)]">{t.scanCodeOrOpenLink || "Scan this code or open the link to import the shared cards."}</span>
             </div>
          )}
        </div>

        <div className="mt-8 pt-8 border-t border-white/5">
          <label className="text-xs font-bold text-[var(--text-muted)] block mb-2 uppercase tracking-widest flex items-center">
            <DownloadIcon className="mr-2" /> {t.importLoadTitle || "Import & Load"}
          </label>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-4 flex-wrap mb-4">
            <button onClick={() => fileInputRef.current.click()} className="neu-btn flex-none sm:flex-1 min-w-[120px] py-3 sm:py-4 font-black uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-center text-xs sm:text-sm rounded-lg sm:rounded-2xl">
              {t.importFile || "Import File (JSON/CSV)"}
            </button>
          </div>
          <label htmlFor="neurodeck-import-code-input" className="text-[11px] font-bold text-[var(--text-muted)] block mb-1.5 uppercase tracking-wider">
            {t.enterSyncOrShareCode || "Sync or share code"}
          </label>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
            <input 
              id="neurodeck-import-code-input"
              type="text" 
              value={importCode} 
              onChange={e => setImportCode(e.target.value)} 
              className="neu-pressed flex-1 px-4 py-3 rounded-xl bg-transparent text-[var(--text-main)] font-black outline-none uppercase min-w-[150px]"
              placeholder={t.syncCodeShortPlaceholder || "Sync or share code"}
            />
            <button 
              onClick={() => { onImportFromCode(importCode); setImportCode(""); }}
              disabled={!importCode}
              className="neu-btn flex-1 sm:flex-none px-5 sm:px-8 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-sm uppercase disabled:opacity-50 text-[var(--text-main)] text-center sm:whitespace-nowrap"
            >
              {t.importCodeBtn || "Import Code"}
            </button>
          </div>

          {/* Recoverable Archived Cards (Finding 7) */}
          <div className="mt-8 pt-8 border-t border-white/10">
            <h3 className="text-sm sm:text-base font-black text-[var(--text-main)] mb-3 flex items-center gap-2 uppercase tracking-widest">
              <i className="fas fa-archive text-[var(--accent)]"></i>
              <span>{t.archivedCardsTitle || "Archived Cards"} ({archivedCards.length})</span>
            </h3>
            {archivedCards.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] italic">
                {t.archivedCardsEmpty || "No archived cards."}
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {archivedCards.map(card => (
                  <div key={card.id} className="neu-pressed p-3 rounded-xl flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-[var(--text-main)] line-clamp-2 m-0 flex-1">
                      {card.question}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRestoreArchivedCard && onRestoreArchivedCard(card.id)}
                        className="neu-btn px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        {t.restoreAction || "Restore"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onPermanentDeleteArchivedCard && onPermanentDeleteArchivedCard(card.id)}
                        className="neu-btn px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider text-red-400 hover:text-red-300 cursor-pointer"
                        title={t.deleteForeverAction || "Delete forever"}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 pt-8 border-t border-white/10">
          <h3 className="text-sm sm:text-lg font-black text-[var(--text-main)] mb-2 sm:mb-4 flex items-center uppercase tracking-widest">
            <UploadIcon className="mr-2 sm:mr-3 text-[var(--accent)] text-base sm:text-xl" /> {t.rawDeckImport || "Raw Deck Import"}
          </h3>
          <p className="text-[var(--text-muted)] font-medium mb-3 sm:mb-4 text-[10px] sm:text-xs">
            {t.rawDeckImportDesc || "Provide an array of JSON objects containing `question`, `correctAnswer`, and `choices` array."}
          </p>
          <textarea
            className="neu-pressed w-full h-36 sm:h-52 p-3 sm:p-5 font-mono text-[9px] sm:text-xs rounded-xl sm:rounded-2xl border-0 text-[var(--text-main)] outline-none bg-transparent focus-within:ring-2 focus:ring-[var(--accent)] transition-all"
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            placeholder='[ { "question": "Sample Question", "correctAnswer": "Answer A", "choices": ["Answer A", "Answer B"] } ]'
          />
          <div className="mt-3 flex justify-end">
            <button
              onClick={() => onImport(jsonInput)}
              disabled={!jsonInput.trim()}
              className="neu-btn w-full sm:w-auto px-4 sm:px-8 py-2 sm:py-3 font-black uppercase tracking-widest text-[var(--accent)] text-[10px] sm:text-xs rounded-lg sm:rounded-xl disabled:opacity-50"
            >
              {t.importResetDeck || "Import & Reset"}
            </button>
          </div>
        </div>

        <div className="mt-8 pt-8 border-t border-white/10">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <h3 className="text-sm sm:text-lg font-black text-[var(--text-main)] mb-1 flex items-center uppercase tracking-widest">
                <SaveIcon className="mr-2 sm:mr-3 text-[var(--accent)] text-base sm:text-xl" /> {t.lsManagerTitle || "Local Storage Inspector"}
              </h3>
              <p className="text-[var(--text-muted)] font-medium text-[10px] sm:text-xs mb-0">
                {t.lsManagerDesc || "Selectively view and delete individual stored data items in localStorage."}
              </p>
            </div>
            <button
              onClick={() => {
                setShowLsManager(!showLsManager);
                refreshLsItems();
              }}
              className="neu-btn px-3 py-1.5 sm:px-4 sm:py-2 text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[var(--accent)] rounded-lg flex-shrink-0"
            >
              {showLsManager ? (t.hide || "Hide") : `${t.show || "View Keys"} (${lsItems.length})`}
            </button>
          </div>

          {showLsManager && (
            <div className="mt-4 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between gap-2 p-3 neu-flat rounded-xl">
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
                  {lsItems.length} {t.items || "keys found"} ({selectedLsKeys.size} selected)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={refreshLsItems}
                    className="neu-btn px-3 py-1 text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[var(--text-main)] rounded-lg"
                  >
                    Refresh
                  </button>
                  {selectedLsKeys.size > 0 && (
                    <button
                      onClick={handleDeleteSelectedLsKeys}
                      className="neu-btn px-3 py-1 text-[10px] sm:text-xs font-bold uppercase tracking-widest text-[color:var(--color-danger)] rounded-lg"
                    >
                      Delete Selected ({selectedLsKeys.size})
                    </button>
                  )}
                </div>
              </div>

              {lsItems.length > 0 ? (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {lsItems.map(item => {
                    const isSelected = selectedLsKeys.has(item.key);
                    return (
                      <div key={item.key} className="p-3 neu-pressed rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-3 overflow-hidden w-full sm:w-auto flex-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {
                              const next = new Set(selectedLsKeys);
                              if (next.has(item.key)) next.delete(item.key);
                              else next.add(item.key);
                              setSelectedLsKeys(next);
                            }}
                            className="cursor-pointer"
                          />
                          <div className="overflow-hidden flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[var(--accent)] truncate text-[11px] sm:text-xs" title={item.key}>{item.key}</span>
                              <span className="px-2 py-0.5 text-[9px] font-mono rounded bg-white/5 text-[var(--text-muted)] font-bold">{item.formattedSize}</span>
                            </div>
                            <p className="font-mono text-[10px] text-[var(--text-muted)] truncate mb-0 mt-0.5 opacity-80" title={item.value}>{item.preview}</p>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteLsKey(item.key)}
                          className="neu-btn px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[color:var(--color-danger)] rounded-lg self-end sm:self-auto"
                        >
                          Delete
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[var(--text-muted)] text-xs text-center py-4 font-mono">No local storage keys found.</p>
              )}
            </div>
          )}
        </div>

        <input
            type="file"
            ref={fileInputRef}
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files);
              if (files.length === 0) return;
              
              files.forEach(file => {
                 const reader = new FileReader();
                 reader.onload = (event) => {
                    const text = event.target.result;
                    const filename = file.name.replace(/\.(json|csv|txt)$/i, '');
                    
                    if (file.name.toLowerCase().endsWith('.json')) {
                       try {
                          const parsed = JSON.parse(text);
                          if (Array.isArray(parsed)) {
                             const formattedDeck = parsed.map((q, idx) => {
                                const correctAnswersArray = q.correctAnswers || (q.correctAnswer ? [q.correctAnswer] : []);
                                return {
                                  ...q,
                                  correctAnswers: correctAnswersArray,
                                  id: q.id || `custom-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 5)}`,
                                  score: 0,
                                  dueTurn: 0,
                                  attempts: 0,
                                  isMastered: false
                                };
                             });
                             handleDirectDropSave({
                               id: Date.now().toString() + Math.random().toString(),
                               name: filename,
                               deck: formattedDeck,
                               completed: false,
                               parentId: null
                             });
                             showToast(`${t.importedFile || "Imported"} ${filename}`);
                          } else if (parsed.myDecks) {
                             onImportProgress(text);
                          }
                       } catch (err) {
                          showToast(`${t.failedToParse || "Failed to parse"} ${filename}`);
                       }
                    } else if (file.name.toLowerCase().endsWith('.csv') || file.name.toLowerCase().endsWith('.txt')) {
                       handleAnkiImport(text, file.name);
                    } else {
                       showToast(t.unsupportedFormat || "Unsupported file format");
                    }
                 };
                 reader.readAsText(file);
              });
              e.target.value = null;
            }}
            accept=".json,.csv,.txt"
            className="hidden"
          />
      </div>


    </div>
    </div>
  );
};
