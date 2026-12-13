import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from 'bootstrap';

const ALL_PRESETS = [
  { name: 'Ultimate Gym Station', stream: 'https://stream.antenne.de/antenne/stream/mp3' },
  { name: 'Heavy Rock & Metal Gym', stream: 'https://stream.rockantenne.de/heavy-metal/stream/mp3' },
  { name: 'Synthwave Workout Drive', stream: 'https://radio.plaza.one/mp3' },
  { name: 'Classic Rock Power', stream: 'https://stream.rockantenne.de/rockantenne/stream/mp3' },
  { name: 'Techno Peak Performance', stream: 'https://listen.technobase.fm/tunein-mp3-pls' },
  { name: 'EDM & House Fitness', stream: 'https://electro.dancewave.online/dance.mp3' },
];

function readStoredPlaylists() {
  try {
    const parsed = JSON.parse(localStorage.getItem('bip_playlists_list') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readInitialHubOptIn() {
  const savedOptIn = localStorage.getItem('playlist_hub_optin');
  if (savedOptIn !== null) {
    return savedOptIn === 'true';
  }
  const initialList = readStoredPlaylists();
  const initialActive = localStorage.getItem('bip_active_playlist_id') || '';
  return !(initialList.length > 0 && initialActive);
}

export default function PlaylistPage() {
  const [playlists, setPlaylists] = useState(() => readStoredPlaylists());
  const [activeId, setActiveId] = useState(() => localStorage.getItem('bip_active_playlist_id') || '');
  const [hubOptIn, setHubOptIn] = useState(() => readInitialHubOptIn());
  const [isConfigOpen, setIsConfigOpen] = useState(() => {
    const optIn = readInitialHubOptIn();
    if (!optIn) return true;
    const initialList = readStoredPlaylists();
    const initialActive = localStorage.getItem('bip_active_playlist_id') || '';
    return !(initialList.length > 0 && initialActive);
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');

  const [modalTitle, setModalTitle] = useState('Body in Progress');
  const [modalMessage, setModalMessage] = useState('');
  const [renameTargetId, setRenameTargetId] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const [draggedIndex, setDraggedIndex] = useState(null);

  const audioRef = useRef(null);
  const customModalRef = useRef(null);

  const stopAllAudio = useCallback(() => {
    localStorage.setItem('bip_header_radio_closed', 'true');
    localStorage.setItem('bip_header_radio_playing', 'false');

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }

    const globalAudio = document.getElementById('bipGlobalRadioAudio');
    if (globalAudio) {
      globalAudio.pause();
      globalAudio.removeAttribute('src');
      globalAudio.load();
    }

    window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
  }, []);

  const openInfoModal = useCallback((title, message) => {
    setRenameTargetId(null);
    setModalTitle(title);
    setModalMessage(message);
    if (customModalRef.current) {
      Modal.getOrCreateInstance(customModalRef.current).show();
    }
  }, []);

  const openRenameModal = useCallback(
    (id) => {
      const target = playlists.find((p) => p.id === id);
      if (!target) return;
      setRenameTargetId(id);
      setRenameValue(target.name);
      setModalTitle('Rename Station');
      setModalMessage('');
      if (customModalRef.current) {
        Modal.getOrCreateInstance(customModalRef.current).show();
      }
    },
    [playlists]
  );

  const confirmRename = () => {
    const trimmed = renameValue.trim();
    if (trimmed && renameTargetId) {
      const updated = playlists.map((p) =>
        p.id === renameTargetId ? { ...p, name: trimmed } : p
      );
      setPlaylists(updated);
      localStorage.setItem('bip_playlists_list', JSON.stringify(updated));

      const rawStation = localStorage.getItem('bip_header_radio_station');
      if (rawStation) {
        try {
          const st = JSON.parse(rawStation);
          if (st && st.id === renameTargetId) {
            localStorage.setItem(
              'bip_header_radio_station',
              JSON.stringify({ ...st, name: trimmed })
            );
            window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
          }
        } catch {}
      }
    }

    setRenameTargetId(null);
    if (customModalRef.current) {
      const inst = Modal.getInstance(customModalRef.current);
      if (inst) inst.hide();
    }
  };

  useEffect(() => {
    const handleHeaderCommand = (e) => {
      const action = e && e.detail ? e.detail.action : null;
      const audioEl = audioRef.current;

      if (!hubOptIn) {
        stopAllAudio();
        return;
      }

      if (action === 'play') {
        localStorage.setItem('bip_header_radio_closed', 'false');
        localStorage.setItem('bip_header_radio_playing', 'true');
        if (audioEl) {
          audioEl.play().catch(() => {});
        }
        window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
      } else if (action === 'pause') {
        localStorage.setItem('bip_header_radio_playing', 'false');
        if (audioEl) {
          audioEl.pause();
        }
        window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
      } else if (action === 'close') {
        stopAllAudio();
        const currentActive = localStorage.getItem('bip_active_playlist_id');
        if (currentActive) {
          setActiveId(currentActive);
        }
      }
    };

    window.addEventListener('bipHeaderRadioCommand', handleHeaderCommand);
    return () => window.removeEventListener('bipHeaderRadioCommand', handleHeaderCommand);
  }, [hubOptIn, stopAllAudio]);

  const activeStation =
    playlists.find((p) => p.id === activeId) || (playlists.length > 0 ? playlists[0] : null);

  useEffect(() => {
    if (!hubOptIn || isConfigOpen || !activeStation) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      return;
    }

    const audioEl = audioRef.current;
    if (!audioEl) return;

    const globalAudio = document.getElementById('bipGlobalRadioAudio');
    const isClosed = localStorage.getItem('bip_header_radio_closed') === 'true';
    const isPlayingStored = localStorage.getItem('bip_header_radio_playing') === 'true';

    const onPlay = () => {
      if (!localStorage.getItem('playlist_hub_optin') || localStorage.getItem('playlist_hub_optin') === 'false') {
        audioEl.pause();
        return;
      }
      if (globalAudio) {
        globalAudio.pause();
      }
      localStorage.setItem('bip_header_radio_closed', 'false');
      localStorage.setItem('bip_header_radio_playing', 'true');
      localStorage.setItem(
        'bip_header_radio_station',
        JSON.stringify({
          id: activeStation.id,
          name: activeStation.name,
          stream: activeStation.stream,
        })
      );
      window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
    };

    const onPause = () => {
      localStorage.setItem('bip_header_radio_playing', 'false');
      window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
    };

    audioEl.addEventListener('play', onPlay);
    audioEl.addEventListener('pause', onPause);

    if (!isClosed && isPlayingStored) {
      audioEl.play().catch(() => {});
    }

    return () => {
      audioEl.removeEventListener('play', onPlay);
      audioEl.removeEventListener('pause', onPause);
    };
  }, [activeStation, hubOptIn, isConfigOpen]);

  const handleToggleHubOptIn = (checked) => {
    setHubOptIn(checked);
    localStorage.setItem('playlist_hub_optin', String(checked));

    if (!checked) {
      setIsConfigOpen(true);
      setShowAddForm(false);
      stopAllAudio();
    } else {
      const storedList = readStoredPlaylists();
      setPlaylists(storedList);
      const storedActive = localStorage.getItem('bip_active_playlist_id') || '';
      if (storedActive && storedList.some((p) => p.id === storedActive)) {
        setActiveId(storedActive);
      } else if (storedList.length > 0) {
        setActiveId(storedList[0].id);
        localStorage.setItem('bip_active_playlist_id', storedList[0].id);
      }
    }
  };

  const handleSaveNewPlaylist = () => {
    if (!hubOptIn) return;
    const trimmedName = newName.trim();
    const trimmedUrl = newUrl.trim();

    if (!trimmedName || !trimmedUrl) {
      openInfoModal('Error', 'Please provide both a station name and a valid URL.');
      return;
    }

    const newObj = { id: `radio_${Date.now()}`, name: trimmedName, stream: trimmedUrl };
    const updated = [...playlists, newObj];
    setPlaylists(updated);
    localStorage.setItem('bip_playlists_list', JSON.stringify(updated));

    if (!activeId) {
      setActiveId(newObj.id);
      localStorage.setItem('bip_active_playlist_id', newObj.id);
    }

    setShowAddForm(false);
    setNewName('');
    setNewUrl('');
  };

  const handleAddPreset = (name, stream) => {
    if (!hubOptIn) return;
    if (playlists.some((p) => p.name === name)) return;
    const newObj = {
      id: `radio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      stream,
    };
    const updated = [...playlists, newObj];
    setPlaylists(updated);
    localStorage.setItem('bip_playlists_list', JSON.stringify(updated));

    if (!activeId) {
      setActiveId(newObj.id);
      localStorage.setItem('bip_active_playlist_id', newObj.id);
    }
  };

  const handleDeletePlaylist = (id) => {
    const updated = playlists.filter((p) => p.id !== id);
    setPlaylists(updated);
    localStorage.setItem('bip_playlists_list', JSON.stringify(updated));

    if (activeId === id) {
      if (updated.length > 0) {
        setActiveId(updated[0].id);
        localStorage.setItem('bip_active_playlist_id', updated[0].id);
      } else {
        setActiveId('');
        localStorage.removeItem('bip_active_playlist_id');
        stopAllAudio();
        setIsConfigOpen(true);
      }
    }
  };

  const handleSaveAndReturnToMain = () => {
    if (!hubOptIn) {
      openInfoModal(
        'Hub Disabled',
        'Please enable Playlist Setup Hub first to access your workout stations.'
      );
      return;
    }

    if (playlists.length > 0) {
      const nextActive = activeId || playlists[0].id;
      setActiveId(nextActive);
      localStorage.setItem('bip_active_playlist_id', nextActive);
      setIsConfigOpen(false);
    } else {
      openInfoModal('Info', 'Please add at least one radio station first.');
    }
  };

  const handleOpenPlaylistHub = () => {
    setIsConfigOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectStation = (id) => {
    if (!hubOptIn) return;
    setActiveId(id);
    localStorage.setItem('bip_active_playlist_id', id);
    localStorage.setItem('bip_header_radio_closed', 'false');
    localStorage.setItem('bip_header_radio_playing', 'true');

    const selectedPl = playlists.find((p) => p.id === id);
    if (selectedPl) {
      localStorage.setItem(
        'bip_header_radio_station',
        JSON.stringify({
          id: selectedPl.id,
          name: selectedPl.name,
          stream: selectedPl.stream,
        })
      );
    }
    window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
  };

  const handleDropReorder = (targetIndex) => {
    if (draggedIndex === null || draggedIndex === targetIndex) return;
    const updated = [...playlists];
    const [movedItem] = updated.splice(draggedIndex, 1);
    updated.splice(targetIndex, 0, movedItem);
    setPlaylists(updated);
    localStorage.setItem('bip_playlists_list', JSON.stringify(updated));
    setDraggedIndex(null);
  };

  const activeNames = playlists.map((p) => p.name);
  const availablePresets = ALL_PRESETS.filter((ap) => !activeNames.includes(ap.name));
  const isClosed = localStorage.getItem('bip_header_radio_closed') === 'true';
  const showPlayerView = hubOptIn && !isConfigOpen && Boolean(activeStation);

  return (
    <div className="row justify-content-center mb-0 pb-0">
      <div
        className="col-lg-8 col-md-10 px-3"
        style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}
      >
        <div className="text-center mb-0">
          <div
            className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-2 shadow-sm"
            style={{
              width: '70px',
              height: '70px',
              backgroundColor: 'rgba(212, 175, 55, 0.15)',
              border: '1.5px solid var(--accent-color)',
            }}
          >
            <i
              className="bi bi-music-note-beamed fs-2"
              style={{ color: 'var(--accent-color)' }}
            ></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-0 text-light-adapt">
            Training Playlist &amp; Audio Hub
          </h3>
          <p className="small theme-text-sub text-light-adapt">
            Listen to high-energy workout radios or add custom audio streams for seamless training
            sessions.
          </p>
        </div>

        {(isConfigOpen || !hubOptIn) && (
          <div
            id="playlistConfigContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
          >
            <div className="d-flex align-items-center justify-content-between p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
              <div>
                <h6 className="fw-bold mb-1 theme-text-title text-light-adapt">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Playlist Setup Hub
                </h6>
                <span className="small theme-text-sub text-light-adapt">
                  {hubOptIn
                    ? 'Enable radio stream integration and presets.'
                    : 'Hub is currently disabled. Turn it on to restore your saved stations and player.'}
                </span>
              </div>
              <div className="form-check form-switch fs-4">
                <input
                  className="form-check-input custom-accent-switch"
                  type="checkbox"
                  role="switch"
                  id="playlistHubOptIn"
                  checked={hubOptIn}
                  onChange={(e) => handleToggleHubOptIn(e.target.checked)}
                />
              </div>
            </div>

            {hubOptIn && (
              <div id="playlistHubContent" className="pt-2">
                {showAddForm && (
                  <div
                    id="addPlaylistFormSection"
                    className="pb-3 border-bottom border-secondary mb-3"
                  >
                    <h6 className="fw-bold mb-2 pt-2" style={{ color: 'var(--accent-color)' }}>
                      Add Custom Audio Stream
                    </h6>
                    <div className="mb-3">
                      <label className="small fw-bold theme-text-title mb-1 text-light-adapt">
                        Stream / Station Name
                      </label>
                      <input
                        type="text"
                        id="newPlaylistName"
                        className="form-control custom-select-dropdown"
                        placeholder="e.g., Heavy Gym Session"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                      />
                    </div>
                    <div className="mb-3">
                      <label className="small fw-bold theme-text-title mb-1 text-light-adapt">
                        Direct Audio Stream / Embed URL
                      </label>
                      <input
                        type="text"
                        id="playlistUrlInput"
                        className="form-control custom-select-dropdown"
                        placeholder="https://stream-url-or-radio-embed"
                        value={newUrl}
                        onChange={(e) => setNewUrl(e.target.value)}
                      />
                    </div>
                    <div className="text-center d-flex justify-content-center gap-2">
                      <button
                        type="button"
                        className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                        style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                        onClick={handleSaveNewPlaylist}
                      >
                        Save Custom Stream
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow btn-outline-secondary"
                        style={{
                          borderColor: 'rgba(255,255,255,0.2)',
                          color: 'var(--text-color)',
                        }}
                        onClick={() => {
                          setShowAddForm(false);
                          setNewName('');
                          setNewUrl('');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="mb-3 text-end">
                  <button
                    type="button"
                    className="btn btn-sm px-3 rounded-pill fw-bold"
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                    onClick={() => setShowAddForm(true)}
                  >
                    <i className="bi bi-plus-circle me-1"></i> Add Custom URL
                  </button>
                </div>

                <div className="pb-4 border-bottom border-secondary mb-4">
                  <h6 className="fw-bold mb-2 text-light-adapt" style={{ fontSize: '0.9rem' }}>
                    <i className="bi bi-stars me-1" style={{ color: 'var(--accent-color)' }}></i>
                    Popular Workout Radio Presets (One-Click Add)
                  </h6>
                  <div
                    id="presetsContainer"
                    className="d-flex flex-column gap-2"
                    style={{ maxHeight: '260px', overflowY: 'auto' }}
                  >
                    {availablePresets.length === 0 ? (
                      <span className="small theme-text-sub text-light-adapt">
                        All radio presets have been added to your session.
                      </span>
                    ) : (
                      availablePresets.map((preset) => (
                        <div
                          key={preset.name}
                          className="d-flex justify-content-between align-items-center p-2 rounded-3 theme-box-toggle border border-secondary"
                        >
                          <div>
                            <strong
                              className="theme-text-title text-light-adapt d-block"
                              style={{ fontSize: '0.85rem' }}
                            >
                              {preset.name}
                            </strong>
                            <span
                              className="small theme-text-sub text-light-adapt"
                              style={{ fontSize: '0.75rem' }}
                            >
                              Verified high quality gym radio.
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm px-3 rounded-pill fw-bold"
                            style={{
                              backgroundColor: 'var(--accent-color)',
                              color: '#111',
                              fontSize: '0.75rem',
                            }}
                            onClick={() => handleAddPreset(preset.name, preset.stream)}
                          >
                            Add Preset
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mb-3 pt-1">
                  <h6 className="fw-bold mb-2 text-light-adapt" style={{ fontSize: '0.9rem' }}>
                    <i
                      className="bi bi-list-nested me-1"
                      style={{ color: 'var(--accent-color)' }}
                    ></i>
                    Manage Saved Streams
                  </h6>
                  <div id="savedPlaylistsContainer" className="d-flex flex-column gap-2">
                    {playlists.length === 0 ? (
                      <span className="small theme-text-sub text-light-adapt">
                        No radio stations added yet. Choose a preset above.
                      </span>
                    ) : (
                      playlists.map((pl) => (
                        <div
                          key={pl.id}
                          className="d-flex justify-content-between align-items-center p-3 rounded-3 theme-box-toggle border border-secondary"
                        >
                          <div className="d-flex align-items-center gap-2">
                            <i
                              className="bi bi-broadcast"
                              style={{ color: 'var(--accent-color)' }}
                            ></i>
                            <strong className="theme-text-title text-light-adapt">{pl.name}</strong>
                          </div>
                          <div className="d-flex align-items-center gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary py-1 px-2 rounded-pill"
                              style={{
                                fontSize: '0.75rem',
                                borderColor: 'rgba(255,255,255,0.2)',
                                color: 'var(--text-color)',
                              }}
                              onClick={() => openRenameModal(pl.id)}
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger py-1 px-2 rounded-pill"
                              style={{ fontSize: '0.75rem' }}
                              onClick={() => handleDeletePlaylist(pl.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="text-center pt-3 border-top border-secondary">
                  <button
                    type="button"
                    className="btn btn-sm px-5 py-2 fw-bold rounded-pill shadow"
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                    onClick={handleSaveAndReturnToMain}
                  >
                    Save Configuration
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {showPlayerView && (
          <div
            id="playlistDashboardView"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
          >
            <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
              <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                <i
                  className="bi bi-play-circle-fill me-2"
                  style={{ color: 'var(--accent-color)' }}
                ></i>
                Now Playing / Workout Session
              </h5>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary px-2 px-sm-3 rounded-pill d-inline-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  borderColor: 'rgba(255,255,255,0.2)',
                  color: 'var(--accent-color)',
                }}
                onClick={handleOpenPlaylistHub}
                title="Edit Configuration"
                aria-label="Edit Configuration"
              >
                <i className="bi bi-gear-fill"></i>
                <span className="d-none d-sm-inline ms-1">Edit Configuration</span>
              </button>
            </div>

            <div id="activeRadioContainer" className="mb-3">
              <div className="p-4 text-center rounded-4 theme-box-toggle border border-secondary shadow-sm">
                <div className="mb-3">
                  <i className="bi bi-broadcast display-4 text-warning"></i>
                </div>
                <h4 className="text-light-adapt fw-bold mb-2">{activeStation.name}</h4>
                <p className="small theme-text-sub text-light-adapt mb-3">
                  Live Workout Radio Station
                </p>

                <div className="d-flex flex-column align-items-center gap-3">
                  <audio
                    ref={audioRef}
                    id="workoutRadioAudio"
                    controls
                    autoPlay={!isClosed}
                    className="w-100 rounded-3"
                    style={{ maxWidth: '500px' }}
                    src={activeStation.stream}
                  >
                    Your browser does not support the audio element.
                  </audio>
                </div>
              </div>
            </div>

            <div id="activeStreamsLineByLineContainer" className="d-flex flex-column gap-2">
              {playlists.map((pl, index) => {
                const isThisActive = pl.id === activeStation.id;
                return (
                  <div
                    key={pl.id}
                    className={`d-flex justify-content-between align-items-center p-3 rounded-3 theme-box-toggle border ${
                      isThisActive ? 'border-warning' : 'border-secondary'
                    } drag-item ${draggedIndex === index ? 'opacity-50' : ''}`}
                    draggable
                    onDragStart={() => setDraggedIndex(index)}
                    onDragEnd={() => setDraggedIndex(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropReorder(index);
                    }}
                  >
                    <div className="d-flex align-items-center gap-2">
                      <i
                        className="bi bi-grip-vertical text-muted fs-5 me-1"
                        title="Drag to reorder"
                      ></i>
                      <i
                        className={`bi ${isThisActive ? 'bi-broadcast text-warning fs-5' : 'bi-radio fs-5'}`}
                        style={{ color: 'var(--accent-color)' }}
                      ></i>
                      <strong
                        className="theme-text-title text-light-adapt"
                        style={{ fontSize: '0.9rem' }}
                      >
                        {pl.name}
                      </strong>
                    </div>
                    <div>
                      <button
                        type="button"
                        className="btn btn-sm px-3 rounded-pill fw-bold shadow"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          color: '#111',
                          fontSize: '0.75rem',
                        }}
                        onClick={() => handleSelectStation(pl.id)}
                      >
                        {isThisActive ? 'Active' : 'Select'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div
        ref={customModalRef}
        className="modal fade"
        id="bipCustomModal"
        tabIndex="-1"
        aria-hidden="true"
      >
        <div className="modal-dialog modal-dialog-centered">
          <div
            className="modal-content rounded-4 shadow-lg theme-card border border-secondary"
            style={{
              backgroundColor: 'var(--bg-card, #1e1e1e)',
              color: 'var(--text-color, #ffffff)',
            }}
          >
            <div className="modal-header border-bottom border-secondary">
              <h5
                className="modal-title fw-bold"
                id="bipModalTitle"
                style={{ color: 'var(--accent-color)' }}
              >
                {modalTitle}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                data-bs-dismiss="modal"
                aria-label="Close"
              ></button>
            </div>
            <div className="modal-body text-light-adapt" id="bipModalBody">
              {renameTargetId ? (
                <>
                  <p className="small text-light-adapt mb-2">Enter new name for this station:</p>
                  <input
                    type="text"
                    id="bipPromptRenameInput"
                    className="form-control custom-select-dropdown mb-3"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                  />
                  <div className="text-center">
                    <button
                      type="button"
                      className="btn btn-sm px-4 fw-bold rounded-pill"
                      style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                      onClick={confirmRename}
                    >
                      Save
                    </button>
                  </div>
                </>
              ) : (
                modalMessage
              )}
            </div>
            <div className="modal-footer border-top border-secondary" id="bipModalFooter">
              {!renameTargetId && (
                <button
                  type="button"
                  className="btn btn-sm px-4 fw-bold rounded-pill"
                  data-bs-dismiss="modal"
                  style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                >
                  OK
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
