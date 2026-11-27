import { useEffect, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import {
  AssistantActionsModal,
  type AssistantActionTab,
} from './components/AssistantActionsModal';
import { ChatPanel } from './components/ChatPanel';
import { NotePreviewPanel } from './components/NotePreviewPanel';
import { SettingsModal } from './components/SettingsModal';
import { SidebarPanel } from './components/SidebarPanel';
import { useAppSettings } from './hooks/useAppSettings';
import { useIpcPing } from './hooks/useIpcPing';
import { useVaultState } from './hooks/useVaultState';

export function App() {
  const { pingState, ping } = useIpcPing();
  const {
    vault,
    isScanning,
    vaultError,
    selectedPath,
    activeNote,
    isLoadingNote,
    noteError,
    canGoBack,
    selectFolder,
    refreshVault,
    selectNote,
    goBack,
    handleInboxNoteCreated,
  } = useVaultState();

  const {
    llmConfig,
    indexStatus,
    desktopStatus,
    saveLlmConfig,
    saveDesktopConfig,
    rebuildIndex,
  } = useAppSettings();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [actionsModal, setActionsModal] = useState<{
    open: boolean;
    tab: AssistantActionTab;
  }>({ open: false, tab: 'summary' });
  const [chatFocusSignal, setChatFocusSignal] = useState(0);

  // Listen to globalShortcut & System Tray quick actions from Main
  useEffect(() => {
    if (typeof window.api?.desktop?.onQuickAction !== 'function') {
      return;
    }
    return window.api.desktop.onQuickAction((event) => {
      if (event.action === 'focus-chat') {
        setChatFocusSignal((count) => count + 1);
      } else if (event.action === 'open-summary') {
        setActionsModal({ open: true, tab: 'summary' });
      }
    });
  }, []);

  return (
    <div className="app-shell">
      <AppHeader
        vault={vault}
        pingState={pingState}
        onPing={ping}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <SidebarPanel
        vault={vault}
        vaultError={vaultError}
        isScanning={isScanning}
        selectedPath={selectedPath}
        indexStatus={indexStatus}
        onSelectFolder={selectFolder}
        onRefreshVault={refreshVault}
        onSelectNote={selectNote}
      />

      <NotePreviewPanel
        vault={vault}
        note={activeNote}
        isLoadingNote={isLoadingNote}
        noteError={noteError}
        isScanning={isScanning}
        canGoBack={canGoBack}
        onGoBack={goBack}
        onSelectFolder={selectFolder}
        onSelectNote={selectNote}
      />

      <ChatPanel
        llmConfig={llmConfig}
        vault={vault}
        activeNote={activeNote}
        indexStatus={indexStatus}
        focusInputSignal={chatFocusSignal}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenActions={(tab) => setActionsModal({ open: true, tab })}
        onSelectNote={selectNote}
        onInboxNoteCreated={handleInboxNoteCreated}
      />

      <SettingsModal
        open={isSettingsOpen}
        llmConfig={llmConfig}
        vault={vault}
        indexStatus={indexStatus}
        desktopStatus={desktopStatus}
        onClose={() => setIsSettingsOpen(false)}
        onSaveLlmConfig={saveLlmConfig}
        onSaveDesktopConfig={saveDesktopConfig}
        onSelectVaultFolder={selectFolder}
        onRebuildIndex={rebuildIndex}
      />

      <AssistantActionsModal
        open={actionsModal.open}
        initialTab={actionsModal.tab}
        vault={vault}
        llmConfig={llmConfig}
        onClose={() => setActionsModal((prev) => ({ ...prev, open: false }))}
        onNoteCreated={handleInboxNoteCreated}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />
    </div>
  );
}
