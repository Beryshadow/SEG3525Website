import { useState, useEffect, useCallback, useRef } from 'react';
import { getTokenHash, reconcileProgressData, generateSecureCode } from '../utils/helpers';

const SYNC_API_BASE = import.meta.env.DEV ? 'http://localhost:3001/api/sync' : '/api/sync';

async function safeJson(res) {
  try {
    const contentType = res.headers?.get?.('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function hashPayload(obj) {
  try {
    const str = JSON.stringify(obj);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${str.length}:${(h >>> 0).toString(36)}`;
  } catch {
    return String(Date.now());
  }
}

export function useNeuroSync({
  myDecks, setMyDecks,
  currentDeck, setCurrentDeck,
  archivedCards = [], setArchivedCards,
  deletedDecks = {}, setDeletedDecks,
  deletedCards = {}, setDeletedCards,
  loadedDeckId, setLoadedDeckId,
  streak, setStreak,
  selectedModel, setSelectedModel,
  cardOrderMode, setCardOrderMode,
  servingMode, setServingMode,
  selectedEmbeddingModel, setSelectedEmbeddingModel,
  focusMode, setFocusMode,
  questionTypeSettings, setQuestionTypeSettings,
  deckThemeEnabled, setDeckThemeEnabled,
  theme, setTheme,
  showToast, confirm, currentIndex, t
}) {
  const [syncCode, setSyncCode] = useState(() => {
    try {
      return localStorage.getItem('neurodeck-sync-code') || "";
    } catch {
      return "";
    }
  });
  const syncHash = getTokenHash(syncCode);
  const [syncVersion, setSyncVersion] = useState(() => {
    try {
      const parsed = parseInt(localStorage.getItem('neurodeck-sync-version'), 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const [pairingCode, setPairingCode] = useState("");
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [datasetId] = useState(() => {
    try {
      let id = localStorage.getItem('neurodeck-dataset-id');
      if (!id) {
        if (window.crypto && window.crypto.getRandomValues) {
          const array = new Uint8Array(32);
          window.crypto.getRandomValues(array);
          id = Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
        } else {
          id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36);
        }
        localStorage.setItem('neurodeck-dataset-id', id);
      }
      return id;
    } catch {
      return generateSecureCode(16);
    }
  });

  const syncTimeoutRef = useRef(null);
  const pairingTimeoutRef = useRef(null);
  const inFlightPullRef = useRef(null);
  const lastSyncedSigRef = useRef(null);
  const syncVersionRef = useRef(syncVersion);
  syncVersionRef.current = syncVersion;

  // Keep a live ref to latest state so async fetch callbacks never merge stale closures
  const latestStateRef = useRef({});
  latestStateRef.current = {
    myDecks, currentDeck, archivedCards, deletedDecks, deletedCards,
    loadedDeckId, streak, selectedModel, cardOrderMode, servingMode,
    selectedEmbeddingModel, focusMode, questionTypeSettings,
    deckThemeEnabled, theme, syncCode, t
  };

  const buildSyncPayload = useCallback((overrides = {}) => {
    const s = latestStateRef.current;
    return {
      myDecks: overrides.myDecks !== undefined ? overrides.myDecks : s.myDecks,
      currentDeck: overrides.currentDeck !== undefined ? overrides.currentDeck : s.currentDeck,
      archivedCards: overrides.archivedCards !== undefined ? overrides.archivedCards : s.archivedCards,
      deletedDecks: overrides.deletedDecks !== undefined ? overrides.deletedDecks : s.deletedDecks,
      deletedCards: overrides.deletedCards !== undefined ? overrides.deletedCards : s.deletedCards,
      loadedDeckId: overrides.loadedDeckId !== undefined ? overrides.loadedDeckId : s.loadedDeckId,
      streak: overrides.streak !== undefined ? overrides.streak : s.streak,
      selectedModel: overrides.selectedModel !== undefined ? overrides.selectedModel : s.selectedModel,
      cardOrderMode: overrides.cardOrderMode !== undefined ? overrides.cardOrderMode : s.cardOrderMode,
      servingMode: overrides.servingMode !== undefined ? overrides.servingMode : s.servingMode,
      selectedEmbeddingModel: overrides.selectedEmbeddingModel !== undefined ? overrides.selectedEmbeddingModel : s.selectedEmbeddingModel,
      focusMode: overrides.focusMode !== undefined ? overrides.focusMode : s.focusMode,
      questionTypeSettings: overrides.questionTypeSettings !== undefined ? overrides.questionTypeSettings : s.questionTypeSettings,
      deckThemeEnabled: overrides.deckThemeEnabled !== undefined ? overrides.deckThemeEnabled : s.deckThemeEnabled,
      appTheme: overrides.appTheme !== undefined ? overrides.appTheme : s.theme
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('neurodeck-sync-code', syncCode);
      localStorage.setItem('neurodeck-sync-version', String(syncVersion));
    } catch {}
  }, [syncCode, syncVersion]);

  useEffect(() => {
    return () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      if (pairingTimeoutRef.current) clearTimeout(pairingTimeoutRef.current);
    };
  }, []);

  // Auto-expire displayed pairingCode after 5 minutes (matching server TTL) or when disconnected
  useEffect(() => {
    if (pairingTimeoutRef.current) clearTimeout(pairingTimeoutRef.current);
    if (!syncCode) {
      if (pairingCode) setPairingCode("");
      return;
    }
    if (pairingCode) {
      pairingTimeoutRef.current = setTimeout(() => {
        setPairingCode("");
      }, 5 * 60 * 1000);
    }
  }, [pairingCode, syncCode]);

  // Multi-tab same-browser sync for syncCode and syncVersion via storage events
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'neurodeck-sync-code') {
        const nextCode = e.newValue || "";
        if (nextCode !== latestStateRef.current.syncCode) {
          setSyncCode(nextCode);
        }
      } else if (e.key === 'neurodeck-sync-version') {
        const parsed = parseInt(e.newValue, 10);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed !== syncVersionRef.current) {
          syncVersionRef.current = parsed;
          setSyncVersion(parsed);
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Forward ref so handleImportFromCode / handleCloudSyncDownload / forcePushToCloud can call each other safely
  const handlersRef = useRef({});

  const forcePushToCloud = useCallback(async (codeToUse, manual = false, { skipExpectedVersion = false } = {}) => {
    const s = latestStateRef.current;
    const code = (codeToUse || s.syncCode || '').trim().toUpperCase();
    if (!code) return false;
    const payload = buildSyncPayload();
    const body = { data: payload, datasetId, type: 'sync' };
    if (!skipExpectedVersion && syncVersionRef.current > 0) {
      body.expectedVersion = syncVersionRef.current;
    }

    try {
      const res = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(code)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const resData = await safeJson(res);
      if (res.ok) {
        const nextVer = typeof resData?.version === 'number' ? resData.version : syncVersionRef.current + 1;
        syncVersionRef.current = nextVer;
        setSyncVersion(nextVer);
        lastSyncedSigRef.current = hashPayload(payload);
        if (manual) showToast(s.t.cloudSyncPushed || "Cloud sync: Data pushed initially.");
        return true;
      }
      if (res.status === 409) {
        // Server has a newer version — pull, reconcile, and push the merged result
        if (handlersRef.current.handleCloudSyncDownload) {
          await handlersRef.current.handleCloudSyncDownload(code, manual, true);
        }
        return false;
      }
      if (res.status === 410) {
        showToast(s.t.cloudDataWipedRemotely || "Cloud data was remotely wiped. Sync disabled.");
        setSyncCode("");
        setSyncVersion(0);
        return false;
      }
      let reason = resData?.error || "Server error";
      if (res.status === 413) reason = "Data too large to sync";
      else if (res.status === 429) reason = "Rate limited";
      showToast(`${s.t.cloudSyncFailed || "Cloud sync failed:"} ${reason}`);
      return false;
    } catch (err) {
      console.error("Auto-push error", err);
      showToast(err.message === "Failed to fetch"
        ? (s.t.cloudSyncFailedNetwork || "Cloud sync failed: Network error")
        : (s.t.cloudSyncFailedUnexpected || "Cloud sync failed: Unexpected error"));
      return false;
    }
  }, [buildSyncPayload, datasetId, showToast]);

  const handleImportFromCode = useCallback(async (rawCode) => {
    const code = (rawCode || '').trim().toUpperCase();
    if (!code) return;
    const s = latestStateRef.current;
    try {
      const res = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(code)}/version`);
      if (!res.ok) {
        if (res.status === 404) showToast(s.t.shareCodeExpiredInvalid || "Share code expired or invalid.");
        else if (res.status === 429) showToast(s.t.rateLimitedTryAgain || "Rate limited, try again later.");
        else showToast(s.t.failedConnectSyncServer || "Failed to connect to sync server.");
        return;
      }
      const dataRes = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(code)}`);
      if (!dataRes.ok) {
        if (dataRes.status === 404) showToast(s.t.shareCodeExpiredInvalid || "Share code expired or invalid.");
        else if (dataRes.status === 429) showToast(s.t.rateLimitedTryAgain || "Rate limited, try again later.");
        else showToast(s.t.failedConnectSyncServer || "Failed to connect to sync server.");
        return;
      }
      const data = await safeJson(dataRes);

      if (data && data.data) {
        if (data.data.myDecks !== undefined || data.data.currentDeck !== undefined || data.data.pointer) {
          showToast(s.t.detectedSyncCodeImporting || "Detected sync code in import input. Connecting...");
          if (handlersRef.current.handleConnectSyncCode) {
            handlersRef.current.handleConnectSyncCode(code);
          }
          return;
        }

        const alreadyImported = s.myDecks.find(d => d.originalShareCode === code);
        if (alreadyImported) {
          const rootToLoad = s.myDecks.find(d => d.originalShareCode === code && d.parentId === null) || alreadyImported;
          setCurrentDeck(rootToLoad.deck);
          setLoadedDeckId(rootToLoad.id);
          showToast(s.t.deckAlreadyImported || "Deck already imported. Loaded from library!");
          return;
        }

        if (Array.isArray(data.data.sharedDecks)) {
          const newDecks = data.data.sharedDecks;
          const idMap = {};
          const remappedDecks = newDecks.map(d => {
            const newId = Date.now().toString() + Math.random().toString();
            idMap[d.id] = newId;
            return { ...d, id: newId, originalId: d.id };
          });
          const finalizedDecks = remappedDecks.map(d => {
            const finalized = { ...d, parentId: d.parentId && idMap[d.parentId] ? idMap[d.parentId] : null, originalShareCode: code };
            delete finalized.originalId;
            return finalized;
          });
          setMyDecks(prev => [...finalizedDecks, ...prev]);

          const rootDeck = finalizedDecks.find(d => d.parentId === null) || finalizedDecks[0];
          if (rootDeck) {
            setCurrentDeck(rootDeck.deck);
            setLoadedDeckId(rootDeck.id);
          }

          showToast(s.t.hierarchyImportedSaved || "Hierarchy imported and saved to My Decks!");
        } else if (Array.isArray(data.data.sharedDeck)) {
          const newDeck = data.data.sharedDeck;
          const choice = await confirm({
            title: s.t.importDeckTitle || "Import Shared Deck",
            message: s.t.importDeckMessage || "Would you like to append these shared cards to your current deck, or save as a new deck in 'My Decks'?",
            buttons: [
              { label: s.t.append || "Append", value: "append", primary: true },
              { label: s.t.newDeck || "New Deck", value: "new" },
              { label: s.t.cancel || "Cancel", value: null, secondary: true }
            ]
          });

          if (choice === "append") {
            setCurrentDeck(prev => [...prev, ...newDeck]);
            showToast(s.t.cardsAppended || "Cards appended to current deck!");
          } else if (choice === "new") {
            const newDeckObj = {
              id: Date.now().toString(),
              name: data.data.sharedName || `Imported Deck ${code}`,
              deck: newDeck,
              completed: false,
              parentId: null,
              originalShareCode: code
            };
            setMyDecks(prev => [newDeckObj, ...prev]);
            setCurrentDeck(newDeckObj.deck);
            setLoadedDeckId(newDeckObj.id);
            showToast(s.t.savedAsNewDeck || "Saved as new deck in My Decks!");
          }
        } else {
          showToast(s.t.codeNotSharedDeck || "Code does not contain a shared deck.");
        }
      } else {
        showToast(s.t.codeNotSharedDeck || "Code does not contain a shared deck.");
      }
    } catch (err) {
      console.error(err);
      showToast(err.message === "Failed to fetch"
        ? (s.t.networkFailedImport || "Network connection failed during import.")
        : (s.t.errorDuringImport || "An unexpected error occurred during import."));
    }
  }, [confirm, setCurrentDeck, setLoadedDeckId, setMyDecks, showToast]);

  const handleCloudSyncDownload = useCallback(async (rawCode, manual = false, forceReconcile = false) => {
    const code = (rawCode || '').trim().toUpperCase();
    if (!code) return;

    // Coalesce concurrent pulls on the same code so focus + SSE never race
    if (inFlightPullRef.current && inFlightPullRef.current.code === code) {
      if (!forceReconcile && !manual) {
        return inFlightPullRef.current.promise;
      }
      try { await inFlightPullRef.current.promise; } catch {}
    }

    const runPull = async () => {
      const s = latestStateRef.current;

      try {
        const res = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(code)}`);
        if (res.status === 410) {
          showToast(s.t.cloudDataWipedRemotely || "Cloud data was remotely wiped. Sync disabled.");
          setSyncCode("");
          setSyncVersion(0);
          return;
        }
        if (res.status === 404) {
          if (code.length >= 64) {
            // Server restarted or session expired — re-upload local state to re-hydrate the relay
            await forcePushToCloud(code, false, { skipExpectedVersion: true });
          } else {
            showToast(s.t.syncCodeExpiredNotFound || "Sync code expired or not found.");
            setSyncCode("");
            setSyncVersion(0);
          }
          return;
        }
        if (!res.ok) {
          let reason = "Server error";
          if (res.status === 413) reason = "Payload too large";
          else if (res.status === 403) reason = "Access denied";
          else if (res.status === 429) reason = "Rate limited";
          else if (res.status === 400) reason = "Invalid request";
          console.warn(`Failed to pull sync data: ${reason}`);
          if (manual) showToast(`${s.t.failedToPullSync || "Failed to pull sync data:"} ${reason}`);
          return;
        }

        const data = await safeJson(res);
        if (!data || !data.data || typeof data.data !== 'object') {
          if (manual) showToast(s.t?.syncError || "An unexpected error occurred.");
          return;
        }

        if (typeof data.data.pointer === 'string' && data.data.pointer.length >= 4) {
          const targetChannel = data.data.pointer.toUpperCase();
          showToast(s.t.connectingSecureChannel || "Connecting to secure channel...");
          if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
          lastSyncedSigRef.current = hashPayload(buildSyncPayload());
          syncVersionRef.current = 0;
          setSyncVersion(0);
          setSyncCode(targetChannel);
          setPairingCode(code);
          // Release current pairing-code lock before pulling targetChannel
          inFlightPullRef.current = null;
          await handleCloudSyncDownload(targetChannel, true, true);
          return;
        }

        if (data.data.sharedDeck || data.data.sharedDecks) {
          showToast(s.t.detectedShareCodeImporting || "Detected share code in sync input. Importing...");
          await handleImportFromCode(code);
          return;
        }

        const serverVersion = typeof data.version === 'number' ? data.version : 0;
        if (forceReconcile || manual || serverVersion > syncVersionRef.current) {
          if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);

          // Read freshest local state AFTER await fetch() completes to avoid stale-closure clobbering
          const live = latestStateRef.current;
          const localState = {
            myDecks: live.myDecks,
            currentDeck: live.currentDeck,
            archivedCards: live.archivedCards,
            deletedDecks: live.deletedDecks,
            deletedCards: live.deletedCards,
            loadedDeckId: live.loadedDeckId,
            streak: live.streak
          };
          const reconciled = reconcileProgressData(localState, data.data || {});

          const reconciledPayload = buildSyncPayload({
            myDecks: reconciled.myDecks,
            currentDeck: reconciled.currentDeck,
            archivedCards: reconciled.archivedCards,
            deletedDecks: reconciled.deletedDecks,
            deletedCards: reconciled.deletedCards,
            loadedDeckId: reconciled.loadedDeckId,
            streak: reconciled.streak,
            selectedModel: data.data.selectedModel || live.selectedModel,
            cardOrderMode: data.data.cardOrderMode || live.cardOrderMode,
            servingMode: data.data.servingMode || live.servingMode,
            selectedEmbeddingModel: data.data.selectedEmbeddingModel || live.selectedEmbeddingModel,
            focusMode: data.data.focusMode || live.focusMode,
            questionTypeSettings: data.data.questionTypeSettings || live.questionTypeSettings,
            deckThemeEnabled: data.data.deckThemeEnabled !== undefined ? data.data.deckThemeEnabled : live.deckThemeEnabled,
            appTheme: data.data.appTheme || live.theme
          });
          // Mark reconciled payload as synced so auto-push doesn't echo it back
          lastSyncedSigRef.current = hashPayload(reconciledPayload);

          if (Array.isArray(reconciled.myDecks)) setMyDecks(reconciled.myDecks);
          if (Array.isArray(reconciled.currentDeck)) setCurrentDeck(reconciled.currentDeck);
          if (Array.isArray(reconciled.archivedCards) && setArchivedCards) setArchivedCards(reconciled.archivedCards);
          if (reconciled.deletedDecks && setDeletedDecks) setDeletedDecks(reconciled.deletedDecks);
          if (reconciled.deletedCards && setDeletedCards) setDeletedCards(reconciled.deletedCards);
          if (reconciled.loadedDeckId !== undefined) setLoadedDeckId(reconciled.loadedDeckId);
          if (reconciled.streak !== undefined) setStreak(reconciled.streak);

          if (data.data.selectedModel) setSelectedModel(data.data.selectedModel);
          if (data.data.cardOrderMode) setCardOrderMode(data.data.cardOrderMode);
          if (data.data.servingMode) setServingMode(data.data.servingMode);
          if (data.data.selectedEmbeddingModel) setSelectedEmbeddingModel(data.data.selectedEmbeddingModel);
          if (data.data.focusMode) setFocusMode(data.data.focusMode);
          if (data.data.questionTypeSettings) setQuestionTypeSettings(data.data.questionTypeSettings);
          if (data.data.deckThemeEnabled !== undefined && setDeckThemeEnabled) setDeckThemeEnabled(data.data.deckThemeEnabled);
          if (data.data.appTheme && setTheme) setTheme(data.data.appTheme);

          syncVersionRef.current = serverVersion;
          setSyncVersion(serverVersion);

          if (manual || forceReconcile) {
            setSyncCode(code);
            if (manual) {
              showToast(live.t.cloudSyncPulled || "Cloud sync: Progress merged & synced successfully.");
            }

            try {
              const pushRes = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(code)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  data: reconciledPayload,
                  expectedVersion: serverVersion,
                  datasetId,
                  type: 'sync'
                })
              });
              const pushJson = await safeJson(pushRes);
              if (pushRes.ok && typeof pushJson?.version === 'number') {
                syncVersionRef.current = pushJson.version;
                setSyncVersion(pushJson.version);
              }
            } catch (err) {
              console.error("Reconciled push error:", err);
            }
          }
        } else if (manual) {
          showToast(s.t?.syncUpToDate || "Connected! You are already up to date.");
        }
      } catch (err) {
        console.error("Auto-pull error", err);
        if (manual) {
          showToast(err.message === "Failed to fetch"
            ? (s.t?.syncNetError || "Network connection failed.")
            : (s.t?.syncError || "An unexpected error occurred."));
        }
      }
    };

    const promise = runPull().finally(() => {
      if (inFlightPullRef.current?.promise === promise) {
        inFlightPullRef.current = null;
      }
    });
    inFlightPullRef.current = { code, promise };
    return promise;
  }, [
    buildSyncPayload, datasetId, forcePushToCloud, handleImportFromCode, showToast,
    setMyDecks, setCurrentDeck, setArchivedCards, setDeletedDecks, setDeletedCards,
    setLoadedDeckId, setStreak, setSelectedModel, setCardOrderMode, setServingMode,
    setSelectedEmbeddingModel, setFocusMode, setQuestionTypeSettings, setDeckThemeEnabled, setTheme
  ]);

  const handleConnectSyncCode = useCallback((codeToConnect) => {
    syncVersionRef.current = 0;
    setSyncVersion(0);
    handleCloudSyncDownload(codeToConnect, true, true);
  }, [handleCloudSyncDownload]);

  handlersRef.current = {
    handleCloudSyncDownload,
    handleConnectSyncCode,
    forcePushToCloud
  };

  const handleGenerateSyncCode = useCallback(async () => {
    setIsGeneratingCode(true);
    const s = latestStateRef.current;

    let currentChannel = s.syncCode;
    if (!currentChannel || currentChannel.length < 64) {
      if (window.crypto && window.crypto.getRandomValues) {
        const array = new Uint8Array(32);
        window.crypto.getRandomValues(array);
        currentChannel = Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      } else {
        currentChannel = generateSecureCode(64);
      }
      setSyncCode(currentChannel);
    }

    let newPairingCode = "";
    let attempts = 0;
    let success = false;

    while (attempts < 5 && !success) {
      attempts++;
      newPairingCode = generateSecureCode(6);

      try {
        const res = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(newPairingCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: { pointer: currentChannel }, datasetId, type: 'pairing' })
        });

        if (res.status === 409) {
          continue;
        }

        if (res.status === 429) {
          const errorData = await safeJson(res);
          showToast(errorData?.error || s.t.highDemand || "Try again later, we are experiencing high demand.");
          setIsGeneratingCode(false);
          return;
        }

        if (res.ok) {
          success = true;
        }
      } catch (e) {
        console.error("Failed to push pairing pointer", e);
        showToast(s.t.failedConnectSyncServer || "Failed to connect to sync server.");
        setIsGeneratingCode(false);
        return;
      }
    }

    if (!success) {
      showToast(s.t.failedGeneratePairingCode || "Failed to generate a unique pairing code. Try again.");
      setIsGeneratingCode(false);
      return;
    }

    setPairingCode(newPairingCode);
    await forcePushToCloud(currentChannel, false, { skipExpectedVersion: true });
    setIsGeneratingCode(false);
  }, [datasetId, forcePushToCloud, showToast]);

  const handleClearCloudData = useCallback(async () => {
    const s = latestStateRef.current;
    const isConfirmed = await confirm({
      title: s.t.confirmClearCloudDataTitle || "Clear Cloud Data",
      message: s.t.confirmClearCloudDataMessage || "Are you sure you want to completely wipe all your cloud sync data? This will permanently delete all codes associated with your dataset.",
      buttons: [
        { label: s.t.wipeData || "Wipe Data", value: true, danger: true },
        { label: s.t.cancel || "Cancel", value: false, secondary: true }
      ]
    });

    if (!isConfirmed) return;

    try {
      let totalDeleted = 0;
      let anySuccess = false;

      // 1. Wipe active sync channel directly by syncCode (works reliably across all paired devices)
      if (s.syncCode) {
        const channelRes = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(s.syncCode)}`, {
          method: 'DELETE'
        });
        if (channelRes.ok) {
          anySuccess = true;
          const channelData = await safeJson(channelRes);
          totalDeleted += channelData?.deletedCount || 0;
        }
      }

      // 2. Also wipe any shared decks / pairing pointers tagged with this device's datasetId
      const dsRes = await fetch(`${SYNC_API_BASE}/clear/${encodeURIComponent(datasetId)}`, {
        method: 'DELETE'
      });
      if (dsRes.ok) {
        anySuccess = true;
        const dsData = await safeJson(dsRes);
        totalDeleted += dsData?.deletedCount || 0;
      }

      if (anySuccess) {
        showToast(`${s.t.cloudDataWiped || "Cloud data wiped successfully"} (${totalDeleted} ${s.t.items || "items"}).`);
        setSyncCode("");
        setPairingCode("");
        setSyncVersion(0);
        syncVersionRef.current = 0;
      } else {
        showToast(s.t.failedClearCloudData || "Failed to clear cloud data.");
      }
    } catch (err) {
      showToast(s.t.networkErrorClearingCloudData || "Network error while clearing cloud data.");
    }
  }, [confirm, datasetId, showToast]);

  const handleShareToCode = useCallback(async (withProgress, shareHierarchy = false) => {
    const s = latestStateRef.current;

    let payload;
    let baseNamePrefix;
    if (shareHierarchy && s.loadedDeckId) {
      const getDescendants = (id) => {
        const children = s.myDecks.filter(d => d.parentId === id);
        let descendants = [...children];
        for (const child of children) {
          descendants = [...descendants, ...getDescendants(child.id)];
        }
        return descendants;
      };
      const rootDeck = s.myDecks.find(d => d.id === s.loadedDeckId);
      if (!rootDeck) {
        showToast(s.t.noLoadedDeckToShare || "No loaded deck found to share hierarchy.");
        return null;
      }
      const hierarchy = [rootDeck, ...getDescendants(s.loadedDeckId)];
      const decksToShare = hierarchy.map(d => ({
        ...d,
        deck: withProgress ? d.deck : (d.deck || []).map(q => ({ ...q, score: 0, attempts: 0, isMastered: false }))
      }));
      baseNamePrefix = 'Shared Hierarchy';
      payload = { sharedDecks: decksToShare };
    } else {
      const deckToShare = withProgress ? s.currentDeck : s.currentDeck.map(q => ({
        ...q,
        score: 0,
        attempts: 0,
        isMastered: false
      }));
      baseNamePrefix = 'Shared Deck';
      payload = { sharedDeck: deckToShare };
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const newCode = generateSecureCode(6);
      const bodyPayload = { ...payload, sharedName: `${baseNamePrefix} ${newCode}` };
      try {
        const res = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(newCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: bodyPayload, datasetId, type: 'share' })
        });
        if (res.status === 409) {
          continue; // Collision, retry with fresh code
        }
        if (res.ok) {
          showToast(`${s.t?.shareSuccess || "Shared successfully! Code:"} ${newCode}`);
          navigator.clipboard?.writeText?.(newCode).catch(() => {});
          return newCode;
        }
        const errJson = await safeJson(res);
        let reason = errJson?.error || "Server error";
        if (res.status === 413) reason = "Deck is too large to share";
        else if (res.status === 429) reason = "Rate limited, try again later";
        else if (res.status === 400) reason = "Invalid request format";
        showToast(`${s.t?.syncError || "Share failed:"} ${reason}`);
        return null;
      } catch (err) {
        console.error("Share error", err);
        showToast(err.message === "Failed to fetch"
          ? (s.t.networkFailedSharing || "Network connection failed while sharing.")
          : (s.t.errorWhileSharing || "An unexpected error occurred while sharing."));
        return null;
      }
    }

    showToast(s.t.failedGeneratePairingCode || "Failed to generate a unique share code. Try again.");
    return null;
  }, [datasetId, showToast]);

  // Stable SSE subscription — depends ONLY on [syncCode] so card reviews/edits never cause reconnect storms
  useEffect(() => {
    if (!syncCode) return;
    const activeCode = syncCode;
    const eventSource = new EventSource(`${SYNC_API_BASE}/${encodeURIComponent(activeCode)}/subscribe`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        const s = latestStateRef.current;
        if (data.type === 'wiped') {
          showToast(s.t.cloudDataWipedRemotely || "Cloud data was remotely wiped. Sync disabled.");
          setSyncCode("");
          setSyncVersion(0);
          syncVersionRef.current = 0;
          return;
        }
        if (data.error === 'not_found') {
          if (activeCode.length >= 64) {
            handlersRef.current.forcePushToCloud?.(activeCode, false, { skipExpectedVersion: true });
          } else {
            showToast(s.t.syncCodeExpiredNew || "Sync code expired. Please generate a new one.");
            setSyncCode("");
            setSyncVersion(0);
            syncVersionRef.current = 0;
          }
        } else if (typeof data.version === 'number' && data.version > syncVersionRef.current) {
          handlersRef.current.handleCloudSyncDownload?.(activeCode);
        }
      } catch (err) {
        console.error("SSE parse error", err);
      }
    };

    eventSource.onerror = () => {
      if (eventSource.readyState === EventSource.CLOSED) {
        console.warn("[SYNC] SSE connection closed.");
      }
    };

    return () => {
      eventSource.close();
    };
  }, [syncCode, showToast]);

  // Pull on window focus
  useEffect(() => {
    const onFocus = () => {
      const code = latestStateRef.current.syncCode;
      if (code) {
        handlersRef.current.handleCloudSyncDownload?.(code);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Debounced auto-push on genuine local state changes (skips mount & echoed pulls via signature comparison)
  useEffect(() => {
    if (!syncCode) {
      lastSyncedSigRef.current = null;
      return;
    }
    const currentSig = hashPayload(buildSyncPayload());
    if (lastSyncedSigRef.current === null) {
      // Initial mount with existing syncCode — record baseline without pushing stale local state
      lastSyncedSigRef.current = currentSig;
      return;
    }
    if (currentSig === lastSyncedSigRef.current) {
      return;
    }
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(async () => {
      const s = latestStateRef.current;
      if (!s.syncCode) return;
      const payload = buildSyncPayload();
      const payloadSig = hashPayload(payload);
      if (payloadSig === lastSyncedSigRef.current) return;
      const body = { data: payload, datasetId, type: 'sync' };
      if (syncVersionRef.current > 0) {
        body.expectedVersion = syncVersionRef.current;
      }
      try {
        const res = await fetch(`${SYNC_API_BASE}/${encodeURIComponent(s.syncCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const resData = await safeJson(res);
        if (res.ok) {
          const nextVer = typeof resData?.version === 'number' ? resData.version : syncVersionRef.current + 1;
          syncVersionRef.current = nextVer;
          setSyncVersion(nextVer);
          lastSyncedSigRef.current = payloadSig;
        } else if (res.status === 409) {
          // Concurrent update from another device — pull, reconcile, and push merged state
          await handlersRef.current.handleCloudSyncDownload?.(s.syncCode, false, true);
        } else if (res.status === 410) {
          showToast(s.t.cloudDataWipedRemotely || "Cloud data was remotely wiped. Sync disabled.");
          setSyncCode("");
          setSyncVersion(0);
          syncVersionRef.current = 0;
        } else if (res.status === 413) {
          showToast(s.t.autoSyncFailedSize || "Auto-sync failed: Data too large");
        }
      } catch (err) {
        console.error("Auto-push error", err);
      }
    }, 2000);
  }, [
    currentDeck, currentIndex, streak, myDecks, archivedCards, deletedDecks, deletedCards,
    loadedDeckId, syncCode, selectedModel, cardOrderMode, servingMode,
    selectedEmbeddingModel, focusMode, questionTypeSettings, deckThemeEnabled, theme,
    buildSyncPayload, datasetId, showToast
  ]);

  return {
    syncCode,
    syncHash,
    setSyncCode,
    pairingCode,
    setPairingCode,
    isGeneratingCode,
    syncVersion,
    datasetId,
    handleCloudSyncDownload,
    handleConnectSyncCode,
    forcePushToCloud,
    handleGenerateSyncCode,
    handleClearCloudData,
    handleShareToCode,
    handleImportFromCode
  };
}
