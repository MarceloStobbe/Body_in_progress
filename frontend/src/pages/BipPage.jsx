import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'bootstrap';
import { useAuth } from '../context/AuthContext';
import {
  API_ORIGIN,
  buildApiUrl,
  getAuthHeaders,
  isLocalRuntime,
} from '../api/client';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;

function readPersistenceValue(key) {
  try {
    if (isLocalRuntime()) {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    }
    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePersistenceValue(key, value) {
  try {
    if (isLocalRuntime()) {
      localStorage.setItem(key, String(value));
    } else {
      sessionStorage.setItem(key, String(value));
      localStorage.setItem(key, String(value));
    }
  } catch {}
}

function removePersistenceValue(key) {
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  } catch {}
}

function getAccountScopeKey(authUser = null) {
  try {
    if (authUser?.email) {
      return (
        String(authUser.email)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '_') || 'guest'
      );
    }
    const profileObj = JSON.parse(readPersistenceValue('bip_user_profile') || 'null');
    if (profileObj?.email) {
      return (
        String(profileObj.email)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '_') || 'guest'
      );
    }
  } catch {
    return 'guest';
  }

  const raw =
    readPersistenceValue('bip_user_email') ||
    readPersistenceValue('user_email') ||
    readPersistenceValue('bip_user_id') ||
    readPersistenceValue('user_id') ||
    'guest';
  return String(raw).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'guest';
}

function resolveMediaSrc(rawUrl, folder = 'bip_media') {
  if (!rawUrl) return '';
  const clean = String(rawUrl).trim();
  if (!clean) return '';
  if (
    clean.startsWith('data:') ||
    clean.startsWith('blob:') ||
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('/')
  ) {
    return clean;
  }
  const baseOrigin =
    API_ORIGIN || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${baseOrigin}/static/uploads/${folder}/${clean}`;
}

function parseStoryTimestamp(story) {
  const rawDate = story?.created_at || story?.createdAt;
  if (!rawDate) return null;
  const parsed = new Date(String(rawDate).replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getTime();
}

function isStoryWithin24Hours(story) {
  const ts = parseStoryTimestamp(story);
  if (!ts) return false;
  return Date.now() - ts <= STORY_TTL_MS;
}

function formatSimpleDate(dateString) {
  if (!dateString) return 'Just now';
  const postDate = new Date(String(dateString).replace(' ', 'T'));
  if (Number.isNaN(postDate.getTime())) return 'Just now';

  const today = new Date();
  const isToday =
    postDate.getDate() === today.getDate() &&
    postDate.getMonth() === today.getMonth() &&
    postDate.getFullYear() === today.getFullYear();

  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const isYesterday =
    postDate.getDate() === yesterday.getDate() &&
    postDate.getMonth() === yesterday.getMonth() &&
    postDate.getFullYear() === yesterday.getFullYear();

  if (isToday) return 'Posted today';
  if (isYesterday) return 'Posted yesterday';

  const day = String(postDate.getDate()).padStart(2, '0');
  const month = String(postDate.getMonth() + 1).padStart(2, '0');
  const year = postDate.getFullYear();
  return `${day}/${month}/${year}`;
}

function computeCoverDimensions(srcW, srcH, dstW, dstH) {
  const safeSrcW = srcW > 0 ? srcW : dstW;
  const safeSrcH = srcH > 0 ? srcH : dstH;
  const scale = Math.max(dstW / safeSrcW, dstH / safeSrcH);
  const drawW = safeSrcW * scale;
  const drawH = safeSrcH * scale;
  const centerX = (dstW - drawW) / 2;
  const centerY = (dstH - drawH) / 2;
  return { drawW, drawH, centerX, centerY };
}

function clampPanOffsets(panX, panY, zoomLevel, srcW, srcH, containerW, containerH) {
  const zoomScale = zoomLevel / 100;
  const { drawW, drawH } = computeCoverDimensions(srcW, srcH, containerW, containerH);
  const scaledW = drawW * zoomScale;
  const scaledH = drawH * zoomScale;

  const maxPanX = Math.max(0, (scaledW - containerW) / 2);
  const maxPanY = Math.max(0, (scaledH - containerH) / 2);

  return {
    x: Math.min(maxPanX, Math.max(-maxPanX, panX)),
    y: Math.min(maxPanY, Math.max(-maxPanY, panY)),
  };
}

function getTransformCss(panX, panY, zoomLevel, srcW, srcH, containerW, containerH) {
  const clamped = clampPanOffsets(panX, panY, zoomLevel, srcW, srcH, containerW, containerH);
  const zoomScale = zoomLevel / 100;
  const { drawW, drawH } = computeCoverDimensions(srcW, srcH, containerW, containerH);
  const scaledW = drawW * zoomScale;
  const scaledH = drawH * zoomScale;
  const left = (containerW - scaledW) / 2 + clamped.x;
  const top = (containerH - scaledH) / 2 + clamped.y;

  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${scaledW}px`,
    height: `${scaledH}px`,
    transform: 'none',
  };
}

function readActiveTheme() {
  if (typeof document === 'undefined') return 'dark';
  return document.body.getAttribute('data-theme') || readPersistenceValue('BIP_theme') || 'dark';
}

function readStoredList(key, fallbackArray) {
  try {
    const parsed = JSON.parse(readPersistenceValue(key) || 'null');
    if (Array.isArray(parsed)) return parsed;
  } catch {
    return fallbackArray;
  }
  return fallbackArray;
}

function readStoredObject(key, fallbackObj) {
  try {
    const parsed = JSON.parse(readPersistenceValue(key) || 'null');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    return fallbackObj;
  }
  return fallbackObj;
}

function readActiveProfile(authUser = null) {
  let stored = {};
  try {
    const parsed = JSON.parse(readPersistenceValue('bip_user_profile') || 'null');
    if (parsed && typeof parsed === 'object') stored = parsed;
  } catch {
    stored = {};
  }

  const email = String(authUser?.email || stored?.email || '').trim().toLowerCase();
  let scoped = {};
  if (email) {
    try {
      const parsedScoped = JSON.parse(readPersistenceValue(`bip_profile_${email}`) || 'null');
      if (parsedScoped && typeof parsedScoped === 'object') scoped = parsedScoped;
    } catch {
      scoped = {};
    }
  }

  const resolvedName =
    authUser?.name ||
    stored?.name ||
    scoped?.name ||
    readPersistenceValue('bip_user_name') ||
    (typeof window !== 'undefined' ? window.currentUserName : '') ||
    '';

  const resolvedUsername =
    authUser?.bip_username ||
    authUser?.bipUsername ||
    stored?.bip_username ||
    stored?.bipUsername ||
    scoped?.bip_username ||
    scoped?.bipUsername ||
    '';

  const photoCandidates = [
    authUser?.profile_photo,
    authUser?.profilePhoto,
    stored?.profile_photo,
    stored?.profilePhoto,
    scoped?.profile_photo,
    scoped?.profilePhoto,
    readPersistenceValue('bip_user_profile_photo') || '',
    typeof window !== 'undefined' ? window.userProfilePhotoUrl || '' : '',
  ].filter(Boolean);

  const dataUrlPhoto = photoCandidates.find((p) => String(p).startsWith('data:'));
  const resolvedPhoto = dataUrlPhoto || photoCandidates[0] || '';

  return {
    ...scoped,
    ...stored,
    ...(authUser || {}),
    email,
    name: resolvedName,
    bip_username: resolvedUsername,
    profile_photo: resolvedPhoto,
    profilePhoto: resolvedPhoto,
  };
}

export default function BipPage() {
  const localMode = isLocalRuntime();
  const { user: authUser, login } = useAuth() || {};

  const [theme, setTheme] = useState(() => readActiveTheme());
  const [accountKey, setAccountKey] = useState(() => getAccountScopeKey(authUser));
  const [profileSnapshot, setProfileSnapshot] = useState(() => readActiveProfile(authUser));
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setProfileSnapshot((prev) => {
      const next = readActiveProfile(authUser);
      return { ...prev, ...next };
    });
    const nextKey = getAccountScopeKey(authUser);
    setAccountKey((prev) => (prev === nextKey ? prev : nextKey));
  }, [authUser]);

  useEffect(() => {
    setTheme(readActiveTheme());
    const observer = new MutationObserver(() => {
      setTheme(readActiveTheme());
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    const syncAccount = () => {
      const nextKey = getAccountScopeKey(authUser);
      setAccountKey((prev) => (prev === nextKey ? prev : nextKey));
      setProfileSnapshot(readActiveProfile(authUser));
    };

    window.addEventListener('storage', syncAccount);
    window.addEventListener('bipProfileUpdated', syncAccount);
    const interval = setInterval(syncAccount, 1000);

    return () => {
      observer.disconnect();
      window.removeEventListener('storage', syncAccount);
      window.removeEventListener('bipProfileUpdated', syncAccount);
      clearInterval(interval);
    };
  }, [authUser]);

  useEffect(() => {
    const emailParam = profileSnapshot?.email
      ? `?email=${encodeURIComponent(profileSnapshot.email)}`
      : '';
    fetch(buildApiUrl(`/api/profile${emailParam}`), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const p = data.profile || data.user || data;
        if (!p || typeof p !== 'object') return;
        const merged = readActiveProfile({
          ...profileSnapshot,
          ...p,
          profile_photo:
            p.profile_photo ||
            p.profilePhoto ||
            profileSnapshot?.profile_photo ||
            '',
        });
        setProfileSnapshot(merged);
        if (merged.profile_photo) {
          writePersistenceValue('bip_user_profile_photo', merged.profile_photo);
          if (typeof window !== 'undefined') {
            window.userProfilePhotoUrl = merged.profile_photo;
          }
        }
        if (typeof login === 'function' && (merged.email || merged.name)) {
          login({ user: merged });
        }
      })
      .catch(() => {});
  }, [profileSnapshot?.email, accountKey]);

  const isLight = theme === 'light';

  const currentUserHandle = useMemo(() => {
    const raw =
      profileSnapshot?.bip_username ||
      profileSnapshot?.bipUsername ||
      profileSnapshot?.username ||
      profileSnapshot?.name ||
      (profileSnapshot?.email ? profileSnapshot.email.split('@')[0] : '') ||
      '';
    return String(raw).trim() || 'User';
  }, [profileSnapshot, accountKey]);

  const currentUserInitial = useMemo(() => {
    const sourceName =
      profileSnapshot?.name ||
      profileSnapshot?.bip_username ||
      profileSnapshot?.bipUsername ||
      profileSnapshot?.username ||
      (profileSnapshot?.email ? profileSnapshot.email.split('@')[0] : '') ||
      currentUserHandle;
    const letter = String(sourceName).trim().charAt(0);
    return letter ? letter.toUpperCase() : 'U';
  }, [profileSnapshot, currentUserHandle, accountKey]);

  const userPhotoUrl = useMemo(() => {
    const raw =
      profileSnapshot?.profile_photo ||
      profileSnapshot?.profilePhoto ||
      '';
    return raw ? resolveMediaSrc(raw, 'profile_photos') : '';
  }, [profileSnapshot, accountKey]);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [userPhotoUrl, accountKey]);

  const hasValidUserPhoto = Boolean(userPhotoUrl) && !avatarLoadError;

  const postsStorageKey = `bip_posts_history_${accountKey}`;
  const storiesStorageKey = `bip_stories_history_${accountKey}`;
  const stateStorageKey = `bip_social_state_${accountKey}`;

  const [stories, setStories] = useState(() =>
    localMode
      ? readStoredList(`bip_stories_history_${getAccountScopeKey(authUser)}`, []).filter(
          isStoryWithin24Hours
        )
      : []
  );

  const [posts, setPosts] = useState(() =>
    localMode ? readStoredList(`bip_posts_history_${getAccountScopeKey(authUser)}`, []) : []
  );

  const [blockedUserIds, setBlockedUserIds] = useState([]);
  const [blockedUsernames, setBlockedUsernames] = useState([]);

  const [currentTab, setCurrentTab] = useState('home');
  const [followingState, setFollowingState] = useState(() =>
    localMode
      ? readStoredObject(`bip_social_state_${getAccountScopeKey(authUser)}`, {}).following || {}
      : {}
  );
  const [likedState, setLikedState] = useState(() =>
    localMode
      ? readStoredObject(`bip_social_state_${getAccountScopeKey(authUser)}`, {}).liked || {}
      : {}
  );
  const [commentsByPost, setCommentsByPost] = useState(() =>
    localMode
      ? readStoredObject(`bip_social_state_${getAccountScopeKey(authUser)}`, {}).comments || {}
      : {}
  );
  const [commentDrafts, setCommentDrafts] = useState({});
  const [captionOverrides, setCaptionOverrides] = useState(() =>
    localMode
      ? readStoredObject(`bip_social_state_${getAccountScopeKey(authUser)}`, {})
          .captionOverrides || {}
      : {}
  );
  const [editDrafts, setEditDrafts] = useState({});
  const [activities, setActivities] = useState(() =>
    localMode
      ? readStoredObject(`bip_social_state_${getAccountScopeKey(authUser)}`, {}).activities || []
      : []
  );

  const persistBipDataToNeon = useCallback(
    (payload) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/bip/state'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    [localMode]
  );

  const recordBipInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue(`bip_interactions_${accountKey}`) || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue(`bip_interactions_${accountKey}`, JSON.stringify(next));
        } catch {}
        return;
      }

      fetch(buildApiUrl('/api/bip/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          event_type: eventType,
          details,
          occurred_at: entry.created_at,
        }),
      }).catch(() => {});
    },
    [localMode, accountKey]
  );

  useEffect(() => {
    if (!localMode) {
      try {
        localStorage.removeItem('bip_posts_history');
        localStorage.removeItem('bip_stories_history');
        localStorage.removeItem(postsStorageKey);
        localStorage.removeItem(storiesStorageKey);
        localStorage.removeItem(stateStorageKey);
      } catch {
        // ignore storage access errors
      }
      setStories([]);
      setPosts([]);
      setBlockedUserIds([]);
      setBlockedUsernames([]);
      setCurrentTab('home');
      setFollowingState({});
      setLikedState({});
      setCommentsByPost({});
      setCommentDrafts({});
      setCaptionOverrides({});
      setEditDrafts({});
      setActivities([]);
      return;
    }

    removePersistenceValue('bip_posts_history');
    removePersistenceValue('bip_stories_history');
    const freshStories = readStoredList(storiesStorageKey, []).filter(isStoryWithin24Hours);
    setStories(freshStories);
    writePersistenceValue(storiesStorageKey, JSON.stringify(freshStories));
    setPosts(readStoredList(postsStorageKey, []));
    const savedState = readStoredObject(stateStorageKey, {});
    setBlockedUserIds([]);
    setBlockedUsernames([]);
    setCurrentTab('home');
    setFollowingState(savedState.following || {});
    setLikedState(savedState.liked || {});
    setCommentsByPost(savedState.comments || {});
    setCommentDrafts({});
    setCaptionOverrides(savedState.captionOverrides || {});
    setEditDrafts({});
    setActivities(savedState.activities || []);
  }, [localMode, accountKey, postsStorageKey, storiesStorageKey, stateStorageKey]);

  const refreshBipData = useCallback(() => {
    const headers = getAuthHeaders(false);

    Promise.all([
      fetch(buildApiUrl('/api/bip/posts'), { credentials: 'include', headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(buildApiUrl('/api/bip/stories'), { credentials: 'include', headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(buildApiUrl('/api/bip/users/blocked'), { credentials: 'include', headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(buildApiUrl('/api/bip/state'), { credentials: 'include', headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([serverPosts, serverStories, blockedData, stateData]) => {
        const idsSet = new Set();
        const namesSet = new Set();

        if (blockedData) {
          (blockedData.blocked_users || []).forEach((u) => {
            if (u?.id !== undefined && u?.id !== null) idsSet.add(String(u.id));
            if (u?.username) namesSet.add(String(u.username).trim().toLowerCase());
          });
          (blockedData.blocked_by_users || []).forEach((u) => {
            if (u?.id !== undefined && u?.id !== null) idsSet.add(String(u.id));
            if (u?.username) namesSet.add(String(u.username).trim().toLowerCase());
          });
        }

        setBlockedUserIds(Array.from(idsSet));
        setBlockedUsernames(Array.from(namesSet));

        const postsList = Array.isArray(serverPosts)
          ? serverPosts
          : Array.isArray(serverPosts?.posts)
          ? serverPosts.posts
          : null;

        if (postsList) {
          const activePosts = postsList.filter((p) => {
            if (p.is_deleted) return false;
            const pid = p.user_id !== undefined && p.user_id !== null ? String(p.user_id) : '';
            const pauthor = String(p.author_name || '').trim().toLowerCase();
            return !idsSet.has(pid) && (!pauthor || !namesSet.has(pauthor));
          });
          setPosts(activePosts);
        }

        const storiesList = Array.isArray(serverStories)
          ? serverStories
          : Array.isArray(serverStories?.stories)
          ? serverStories.stories
          : null;

        if (storiesList) {
          const activeStories = storiesList.filter((s) => {
            if (s.is_deleted) return false;
            if (!isStoryWithin24Hours(s)) return false;
            const sid = s.user_id !== undefined && s.user_id !== null ? String(s.user_id) : '';
            const sauthor = String(s.author_name || '').trim().toLowerCase();
            return !idsSet.has(sid) && (!sauthor || !namesSet.has(sauthor));
          });
          setStories(activeStories);
        }

        const resolvedState = stateData?.state || stateData;
        if (resolvedState && typeof resolvedState === 'object') {
          if (resolvedState.following && typeof resolvedState.following === 'object') {
            setFollowingState(resolvedState.following);
          }
          if (resolvedState.liked && typeof resolvedState.liked === 'object') {
            setLikedState(resolvedState.liked);
          }
          if (resolvedState.comments && typeof resolvedState.comments === 'object') {
            setCommentsByPost(resolvedState.comments);
          }
          if (
            resolvedState.captionOverrides &&
            typeof resolvedState.captionOverrides === 'object'
          ) {
            setCaptionOverrides(resolvedState.captionOverrides);
          }
          if (Array.isArray(resolvedState.activities)) {
            setActivities(resolvedState.activities);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshBipData();
  }, [accountKey, refreshBipData]);

  useEffect(() => {
    const pruneExpiredStories = () => {
      setStories((prev) => prev.filter(isStoryWithin24Hours));
    };
    const timer = setInterval(pruneExpiredStories, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!localMode) return;
    writePersistenceValue(postsStorageKey, JSON.stringify(posts));
  }, [localMode, posts, postsStorageKey]);

  useEffect(() => {
    if (!localMode) return;
    const validStories = stories.filter(isStoryWithin24Hours);
    writePersistenceValue(storiesStorageKey, JSON.stringify(validStories));
  }, [localMode, stories, storiesStorageKey]);

  const [openPostMenuId, setOpenPostMenuId] = useState(null);
  const [openStoryMenu, setOpenStoryMenu] = useState(false);

  const [composerMode, setComposerMode] = useState('post');
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState(null);
  const [uploadedFileObject, setUploadedFileObject] = useState(null);
  const [isVideoMedia, setIsVideoMedia] = useState(false);
  const [mediaDims, setMediaDims] = useState({ width: 0, height: 0 });

  const [zoomLevel, setZoomLevel] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isMutedVideo, setIsMutedVideo] = useState(true);
  const [captionInput, setCaptionInput] = useState('');
  const [musicSearchQuery, setMusicSearchQuery] = useState('');
  const [musicResults, setMusicResults] = useState([]);
  const [musicDropdownOpen, setMusicDropdownOpen] = useState(false);
  const [selectedMusicTrack, setSelectedMusicTrack] = useState('');
  const [selectedMusicPreviewUrl, setSelectedMusicPreviewUrl] = useState('');
  const [previewAudioPlaying, setPreviewAudioPlaying] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [postingLabel, setPostingLabel] = useState('Posting...');
  const [publishError, setPublishError] = useState('');
  const activeSubmissionKeyRef = useRef(null);

  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);
  const [storyAudioPlaying, setStoryAudioPlaying] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState({ type: null, id: null });

  const [reportTarget, setReportTarget] = useState({
    type: null,
    id: null,
    authorId: null,
    authorName: '',
  });
  const [reportReason, setReportReason] = useState('Inappropriate content');
  const [reportDetails, setReportDetails] = useState('');
  const [reportStatusMsg, setReportStatusMsg] = useState('');
  const [blockOnReport, setBlockOnReport] = useState(false);

  const [feedAudioEnabled, setFeedAudioEnabled] = useState(false);
  const [playingFeedPostId, setPlayingFeedPostId] = useState(null);
  const [containerSize, setContainerSize] = useState({ width: 420, height: 420 });

  const syncSocialState = useCallback(
    (nextPartial) => {
      const nextFollowing =
        nextPartial.following !== undefined ? nextPartial.following : followingState;
      const nextLiked = nextPartial.liked !== undefined ? nextPartial.liked : likedState;
      const nextComments =
        nextPartial.comments !== undefined ? nextPartial.comments : commentsByPost;
      const nextCaptionOverrides =
        nextPartial.captionOverrides !== undefined
          ? nextPartial.captionOverrides
          : captionOverrides;
      const nextActivities =
        nextPartial.activities !== undefined ? nextPartial.activities : activities;

      const fullState = {
        following: nextFollowing,
        liked: nextLiked,
        comments: nextComments,
        captionOverrides: nextCaptionOverrides,
        activities: nextActivities,
      };

      if (localMode) {
        writePersistenceValue(stateStorageKey, JSON.stringify(fullState));
      } else {
        persistBipDataToNeon(fullState);
      }
    },
    [
      localMode,
      stateStorageKey,
      followingState,
      likedState,
      commentsByPost,
      captionOverrides,
      activities,
      persistBipDataToNeon,
    ]
  );

  const stateRef = useRef({
    zoomLevel: 100,
    pan: { x: 0, y: 0 },
    mediaDims: { width: 0, height: 0 },
    containerSize: { width: 420, height: 420 },
  });

  stateRef.current = {
    zoomLevel,
    pan,
    mediaDims,
    containerSize,
  };

  const dragRef = useRef({
    active: false,
    pointerType: null,
    startX: 0,
    startY: 0,
  });

  const feedContainerRef = useRef(null);
  const previewContainerRef = useRef(null);
  const fileInputRef = useRef(null);
  const previewAudioRef = useRef(null);
  const storyAudioRef = useRef(null);
  const storyVideoRef = useRef(null);
  const feedAudioRefs = useRef({});
  const feedVideoRefs = useRef({});

  const createPostModalRef = useRef(null);
  const storyViewerModalRef = useRef(null);
  const confirmDeleteModalRef = useRef(null);
  const reportModalRef = useRef(null);
  const validationAlertModalRef = useRef(null);

  const surfaceStyle = {
    backgroundColor: isLight ? '#ffffff' : '#18181b',
    color: isLight ? '#111827' : '#ffffff',
    borderColor: isLight ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.14)',
  };

  const inputFieldStyle = {
    backgroundColor: isLight ? '#ffffff' : '#09090b',
    color: isLight ? '#111827' : '#ffffff',
    borderColor: isLight ? '#cbd5e1' : '#71717a',
  };

  const primaryTextStyle = {
    color: isLight ? '#111827' : '#ffffff',
  };

  const mutedTextStyle = {
    color: isLight ? '#4b5563' : '#cbd5e1',
  };

  const measurePreviewContainer = useCallback(() => {
    const el = previewContainerRef.current;
    if (!el) return { width: 420, height: 420 };
    const rect = el.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || el.clientWidth || 420));
    const h = w;
    setContainerSize({ width: w, height: h });
    return { width: w, height: h };
  }, []);

  const silenceAllFeedMedia = useCallback((exceptPostId = null) => {
    Object.entries(feedAudioRefs.current).forEach(([postId, audioEl]) => {
      if (exceptPostId && String(postId) === String(exceptPostId)) return;
      if (audioEl) {
        try {
          audioEl.pause();
        } catch {
          return;
        }
      }
    });
    Object.entries(feedVideoRefs.current).forEach(([postId, videoEl]) => {
      if (exceptPostId && String(postId) === String(exceptPostId)) return;
      if (videoEl) {
        videoEl.muted = true;
      }
    });
    if (!exceptPostId) {
      setPlayingFeedPostId(null);
    }
  }, []);

  const stopPreviewAudio = useCallback(() => {
    const audioEl = previewAudioRef.current;
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
      } catch {
        return;
      }
    }
    setPreviewAudioPlaying(false);
  }, []);

  const stopActiveStoryAudio = useCallback(() => {
    const audioEl = storyAudioRef.current;
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
      } catch {
        return;
      }
    }
    const videoEl = storyVideoRef.current;
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.currentTime = 0;
      } catch {
        return;
      }
    }
    setStoryAudioPlaying(false);
  }, []);

  const clearSelectedMedia = useCallback(() => {
    setUploadedFileObject(null);
    setUploadedMediaUrl(null);
    setIsVideoMedia(false);
    setMediaDims({ width: 0, height: 0 });
    setZoomLevel(100);
    setPan({ x: 0, y: 0 });
    dragRef.current.active = false;
    dragRef.current.pointerType = null;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  useEffect(() => {
    document.body.classList.add('bip-page');
    const footerCandidates = document.querySelectorAll('footer, .footer, #footer, .app-footer');
    footerCandidates.forEach((el) => {
      if (!el.closest('#bipBottomNav')) {
        el.remove();
      }
    });

    const handleDocClick = (e) => {
      if (!e.target.closest('.bip-post-menu-wrap')) {
        setOpenPostMenuId(null);
      }
      if (!e.target.closest('.bip-story-menu-wrap')) {
        setOpenStoryMenu(false);
      }
      if (!e.target.closest('.bip-music-search-wrap')) {
        setMusicDropdownOpen(false);
      }

      const targetEl = e.target.closest('button, a, [role="button"]');
      if (targetEl) {
        const label =
          targetEl.getAttribute('aria-label') ||
          targetEl.getAttribute('title') ||
          targetEl.id ||
          (targetEl.textContent || '').trim().slice(0, 60);
        recordBipInteraction('click', {
          element_id: targetEl.id || '',
          label,
        });
      }
    };

    document.addEventListener('click', handleDocClick);
    return () => {
      document.removeEventListener('click', handleDocClick);
      document.body.classList.remove('bip-page');
      document.body.classList.remove('bip-story-viewing');
    };
  }, [recordBipInteraction]);

  useEffect(() => {
    const createEl = createPostModalRef.current;
    if (!createEl) return;

    const onShown = () => {
      measurePreviewContainer();
    };
    const onShow = () => {
      silenceAllFeedMedia(null);
      setMusicDropdownOpen(false);
      setPublishError('');
    };
    const onHidden = () => {
      stopPreviewAudio();
      setMusicDropdownOpen(false);
      setPublishError('');
    };

    createEl.addEventListener('show.bs.modal', onShow);
    createEl.addEventListener('shown.bs.modal', onShown);
    createEl.addEventListener('hidden.bs.modal', onHidden);
    return () => {
      createEl.removeEventListener('show.bs.modal', onShow);
      createEl.removeEventListener('shown.bs.modal', onShown);
      createEl.removeEventListener('hidden.bs.modal', onHidden);
    };
  }, [silenceAllFeedMedia, stopPreviewAudio, measurePreviewContainer]);

  useEffect(() => {
    const viewerEl = storyViewerModalRef.current;
    if (!viewerEl) return;

    const onShow = () => {
      silenceAllFeedMedia(null);
      setOpenStoryMenu(false);
      document.body.classList.add('bip-story-viewing');
    };
    const onHide = () => {
      stopActiveStoryAudio();
      setOpenStoryMenu(false);
      document.body.classList.remove('bip-story-viewing');
    };
    const onHidden = () => {
      stopActiveStoryAudio();
      setOpenStoryMenu(false);
      document.body.classList.remove('bip-story-viewing');
    };

    viewerEl.addEventListener('show.bs.modal', onShow);
    viewerEl.addEventListener('hide.bs.modal', onHide);
    viewerEl.addEventListener('hidden.bs.modal', onHidden);
    return () => {
      viewerEl.removeEventListener('show.bs.modal', onShow);
      viewerEl.removeEventListener('hide.bs.modal', onHide);
      viewerEl.removeEventListener('hidden.bs.modal', onHidden);
    };
  }, [silenceAllFeedMedia, stopActiveStoryAudio]);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!dragRef.current.active || dragRef.current.pointerType !== 'mouse') return;
      const nextX = e.clientX - dragRef.current.startX;
      const nextY = e.clientY - dragRef.current.startY;
      const snap = stateRef.current;
      const clamped = clampPanOffsets(
        nextX,
        nextY,
        snap.zoomLevel,
        snap.mediaDims.width,
        snap.mediaDims.height,
        snap.containerSize.width,
        snap.containerSize.height
      );
      setPan(clamped);
    };

    const handleMouseUp = () => {
      if (!dragRef.current.active || dragRef.current.pointerType !== 'mouse') return;
      dragRef.current.active = false;
      dragRef.current.pointerType = null;
      if (previewContainerRef.current) {
        previewContainerRef.current.style.cursor = 'grab';
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  useEffect(() => {
    const trimmed = (musicSearchQuery || '').trim();
    if (trimmed.length < 2) {
      setMusicResults([]);
      setMusicDropdownOpen(false);
      return;
    }

    if (selectedMusicTrack && trimmed === selectedMusicTrack) {
      return;
    }

    const controller = new AbortController();
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=song&limit=5`,
      { signal: controller.signal }
    )
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data.results) ? data.results : [];
        setMusicResults(list);
        setMusicDropdownOpen(list.length > 0);
      })
      .catch(() => {
        setMusicResults([]);
        setMusicDropdownOpen(false);
      });

    return () => controller.abort();
  }, [musicSearchQuery, selectedMusicTrack]);

  const isUserBlocked = useCallback(
    (userId, username) => {
      const idStr = userId !== undefined && userId !== null ? String(userId) : '';
      const nameStr = String(username || '').trim().toLowerCase();
      return (
        (idStr && blockedUserIds.includes(idStr)) ||
        (nameStr && blockedUsernames.includes(nameStr))
      );
    },
    [blockedUserIds, blockedUsernames]
  );

  const visiblePosts = useMemo(() => {
    const filtered = posts.filter((p) => !isUserBlocked(p.user_id, p.author_name));
    if (currentTab === 'following') {
      return filtered.filter((p) => followingState[p.author_name] === true);
    }
    return filtered;
  }, [posts, currentTab, followingState, isUserBlocked]);

  const visibleStories = useMemo(() => {
    return stories.filter(
      (s) => isStoryWithin24Hours(s) && !isUserBlocked(s.user_id, s.author_name)
    );
  }, [stories, isUserBlocked]);

  useEffect(() => {
    if (currentStoryIndex >= visibleStories.length) {
      setCurrentStoryIndex(0);
    }
  }, [visibleStories.length, currentStoryIndex]);

  const activateFeedMediaBox = useCallback(
    (postId, forcePlay) => {
      silenceAllFeedMedia(postId);
      setPlayingFeedPostId(postId);

      const audioEl = feedAudioRefs.current[postId];
      const videoEl = feedVideoRefs.current[postId];

      if (videoEl) {
        videoEl.muted = !feedAudioEnabled;
      }

      if (audioEl) {
        if (feedAudioEnabled && forcePlay) {
          audioEl.play().catch(() => {});
        } else {
          audioEl.pause();
        }
      }
    },
    [feedAudioEnabled, silenceAllFeedMedia]
  );

  useEffect(() => {
    if (currentTab === 'activity' || visiblePosts.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const boxes = Array.from(document.querySelectorAll('.bip-feed-media-box'));
    if (boxes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!feedAudioEnabled) {
          silenceAllFeedMedia(null);
          return;
        }

        let bestPostId = null;
        let bestRatio = 0;

        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestPostId = entry.target.getAttribute('data-post-id');
          }
        });

        if (bestPostId && bestRatio >= 0.45) {
          activateFeedMediaBox(bestPostId, true);
        } else {
          silenceAllFeedMedia(null);
        }
      },
      { threshold: [0.1, 0.45, 0.7] }
    );

    boxes.forEach((box) => observer.observe(box));
    return () => observer.disconnect();
  }, [currentTab, visiblePosts, feedAudioEnabled, activateFeedMediaBox, silenceAllFeedMedia]);

  const openComposerModal = (mode) => {
    silenceAllFeedMedia(null);
    stopPreviewAudio();
    setMusicDropdownOpen(false);
    setPublishError('');
    setComposerMode(mode);
    setIsSubmitting(false);
    activeSubmissionKeyRef.current = null;
    measurePreviewContainer();
    recordBipInteraction('open_composer', { mode });
    if (createPostModalRef.current) {
      Modal.getOrCreateInstance(createPostModalRef.current).show();
    }
  };

  const handleTogglePreviewAudio = () => {
    const audioEl = previewAudioRef.current;
    if (!audioEl || !selectedMusicPreviewUrl) return;

    if (!audioEl.src) {
      audioEl.src = selectedMusicPreviewUrl;
    }

    if (audioEl.paused) {
      audioEl.loop = true;
      audioEl
        .play()
        .then(() => setPreviewAudioPlaying(true))
        .catch(() => {});
    } else {
      audioEl.pause();
      setPreviewAudioPlaying(false);
    }
  };

  const handleMediaFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    const measured = measurePreviewContainer();
    setPublishError('');
    setZoomLevel(100);
    setPan({ x: 0, y: 0 });
    setMediaDims({ width: 0, height: 0 });

    if (!file) {
      setUploadedFileObject(null);
      setUploadedMediaUrl(null);
      setIsVideoMedia(false);
      return;
    }

    setUploadedFileObject(file);
    const isVid = file.type.startsWith('video/');
    setIsVideoMedia(isVid);

    if (isVid) {
      const objectUrl = URL.createObjectURL(file);
      setUploadedMediaUrl(objectUrl);
      setMediaDims({ width: measured.width, height: measured.height });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === 'string') {
        setUploadedMediaUrl(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePreviewMouseDown = (e) => {
    if (!uploadedMediaUrl) return;
    e.preventDefault();
    const measured = measurePreviewContainer();
    dragRef.current = {
      active: true,
      pointerType: 'mouse',
      startX: e.clientX - pan.x,
      startY: e.clientY - pan.y,
    };
    if (!mediaDims.width || !mediaDims.height) {
      setMediaDims({ width: measured.width, height: measured.height });
    }
    if (previewContainerRef.current) {
      previewContainerRef.current.style.cursor = 'grabbing';
    }
  };

  const handlePreviewTouchStart = (e) => {
    if (!uploadedMediaUrl || e.touches.length !== 1) return;
    const measured = measurePreviewContainer();
    dragRef.current = {
      active: true,
      pointerType: 'touch',
      startX: e.touches[0].clientX - pan.x,
      startY: e.touches[0].clientY - pan.y,
    };
    if (!mediaDims.width || !mediaDims.height) {
      setMediaDims({ width: measured.width, height: measured.height });
    }
  };

  const handlePreviewTouchMove = (e) => {
    if (
      !dragRef.current.active ||
      dragRef.current.pointerType !== 'touch' ||
      e.touches.length !== 1
    ) {
      return;
    }
    e.preventDefault();
    const nextX = e.touches[0].clientX - dragRef.current.startX;
    const nextY = e.touches[0].clientY - dragRef.current.startY;
    const snap = stateRef.current;
    setPan(
      clampPanOffsets(
        nextX,
        nextY,
        snap.zoomLevel,
        snap.mediaDims.width,
        snap.mediaDims.height,
        snap.containerSize.width,
        snap.containerSize.height
      )
    );
  };

  const handlePreviewTouchEnd = () => {
    if (!dragRef.current.active || dragRef.current.pointerType !== 'touch') return;
    dragRef.current.active = false;
    dragRef.current.pointerType = null;
  };

  const appendPublishedItem = (isStoryMode, serverPayload) => {
    const nowIso = new Date().toISOString();
    const nextActivities = [
      {
        id: Date.now(),
        type: 'general',
        text: isStoryMode ? 'Created a new story' : 'Created a new publication',
        time: 'Just now',
      },
      ...activities,
    ];

    if (isStoryMode) {
      const createdStory = serverPayload || {
        id: Date.now(),
        author_name: currentUserHandle,
        caption: captionInput,
        music: selectedMusicTrack,
        music_preview_url: selectedMusicPreviewUrl,
        is_video: isVideoMedia,
        is_muted: isMutedVideo,
        media_url: uploadedMediaUrl,
        created_at: nowIso,
      };
      const nextStories = [createdStory, ...stories.filter(isStoryWithin24Hours)];
      setStories(nextStories);
      if (localMode) {
        writePersistenceValue(storiesStorageKey, JSON.stringify(nextStories));
      }
      setActivities(nextActivities);
      syncSocialState({ activities: nextActivities });
      recordBipInteraction('create_story', { story_id: createdStory.id });
    } else {
      const createdPost = serverPayload || {
        id: Date.now(),
        author_name: currentUserHandle,
        caption: captionInput,
        music: selectedMusicTrack,
        music_preview_url: selectedMusicPreviewUrl,
        is_video: isVideoMedia,
        is_muted: isMutedVideo,
        media_url: uploadedMediaUrl,
        created_at: nowIso,
      };
      const nextPosts = [createdPost, ...posts];
      setPosts(nextPosts);
      if (localMode) {
        writePersistenceValue(postsStorageKey, JSON.stringify(nextPosts));
      }
      setActivities(nextActivities);
      syncSocialState({ activities: nextActivities });
      recordBipInteraction('create_post', { post_id: createdPost.id });
    }

    setPublishError('');
    stopPreviewAudio();
    clearSelectedMedia();
    setCaptionInput('');
    setMusicSearchQuery('');
    setMusicResults([]);
    setMusicDropdownOpen(false);
    setSelectedMusicTrack('');
    setSelectedMusicPreviewUrl('');

    if (createPostModalRef.current) {
      const inst = Modal.getInstance(createPostModalRef.current);
      if (inst) inst.hide();
    }
  };

  const sendPostData = (formData, isStoryMode, fallbackMediaUrl) => {
    const endpoint = buildApiUrl(isStoryMode ? '/api/bip/stories' : '/api/bip/posts');
    setPublishError('');

    fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(false),
      body: formData,
    })
      .then(async (res) => {
        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json')
          ? await res.json().catch(() => ({}))
          : { message: await res.text().catch(() => '') };
        if (!res.ok) {
          throw new Error(
            data?.message || data?.error || `Publish failed (HTTP ${res.status})`
          );
        }
        return data;
      })
      .then((data) => {
        const payload = data.story || data.post || data.data || null;
        if (payload) {
          appendPublishedItem(isStoryMode, payload);
        } else if (localMode) {
          appendPublishedItem(isStoryMode, {
            id: Date.now(),
            author_name: currentUserHandle,
            caption: captionInput,
            music: selectedMusicTrack,
            music_preview_url: selectedMusicPreviewUrl,
            is_video: isVideoMedia,
            is_muted: isMutedVideo,
            media_url: fallbackMediaUrl,
            created_at: new Date().toISOString(),
          });
        } else {
          refreshBipData();
          if (createPostModalRef.current) {
            const inst = Modal.getInstance(createPostModalRef.current);
            if (inst) inst.hide();
          }
        }
      })
      .catch((err) => {
        if (localMode) {
          appendPublishedItem(isStoryMode, {
            id: Date.now(),
            author_name: currentUserHandle,
            caption: captionInput,
            music: selectedMusicTrack,
            music_preview_url: selectedMusicPreviewUrl,
            is_video: isVideoMedia,
            is_muted: isMutedVideo,
            media_url: fallbackMediaUrl,
            created_at: new Date().toISOString(),
          });
        } else {
          setPublishError(err?.message || 'Could not publish. Please check connection or server logs.');
        }
      })
      .finally(() => {
        setIsSubmitting(false);
        activeSubmissionKeyRef.current = null;
      });
  };

  const handlePostSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const isStoryMode = composerMode === 'story';

    if (!uploadedFileObject || !uploadedMediaUrl) {
      if (validationAlertModalRef.current) {
        Modal.getOrCreateInstance(validationAlertModalRef.current).show();
      }
      return;
    }

    const submissionKey = `${isStoryMode ? 'story' : 'post'}:${uploadedFileObject.name}:${
      uploadedFileObject.size
    }:${captionInput.trim()}:${selectedMusicTrack}:${zoomLevel}:${pan.x}:${pan.y}`;
    if (activeSubmissionKeyRef.current === submissionKey) return;

    activeSubmissionKeyRef.current = submissionKey;
    setPublishError('');
    setPostingLabel(isStoryMode ? 'Posting story...' : 'Posting publication...');
    setIsSubmitting(true);

    if (isVideoMedia) {
      const formData = new FormData();
      formData.append('media_file', uploadedFileObject);
      formData.append('caption', captionInput);
      formData.append('music', selectedMusicTrack);
      formData.append('music_preview_url', selectedMusicPreviewUrl);
      formData.append('is_muted', String(isMutedVideo));
      sendPostData(formData, isStoryMode, uploadedMediaUrl);
      return;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.src = uploadedMediaUrl;
    img.onload = () => {
      canvas.width = 1080;
      canvas.height = 1080;
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const measured = measurePreviewContainer();
        const previewW = measured.width || 420;
        const previewH = measured.height || 420;
        const srcW = img.naturalWidth || canvas.width;
        const srcH = img.naturalHeight || canvas.height;

        const clampedPan = clampPanOffsets(pan.x, pan.y, zoomLevel, srcW, srcH, previewW, previewH);
        const ratioX = canvas.width / previewW;
        const ratioY = canvas.height / previewH;

        const zoomScale = zoomLevel / 100;
        const { drawW, drawH } = computeCoverDimensions(srcW, srcH, canvas.width, canvas.height);
        const scaledW = drawW * zoomScale;
        const scaledH = drawH * zoomScale;
        const finalX = (canvas.width - scaledW) / 2 + clampedPan.x * ratioX;
        const finalY = (canvas.height - scaledH) / 2 + clampedPan.y * ratioY;

        ctx.drawImage(img, finalX, finalY, scaledW, scaledH);
      }

      const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      canvas.toBlob(
        (blob) => {
          const finalFile = blob
            ? new File([blob], uploadedFileObject.name, { type: 'image/jpeg' })
            : uploadedFileObject;
          const formData = new FormData();
          formData.append('media_file', finalFile);
          formData.append('caption', captionInput);
          formData.append('music', selectedMusicTrack);
          formData.append('music_preview_url', selectedMusicPreviewUrl);
          formData.append('is_muted', String(isMutedVideo));
          sendPostData(formData, isStoryMode, croppedDataUrl || uploadedMediaUrl);
        },
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => {
      setPublishError('Could not process selected image.');
      setIsSubmitting(false);
      activeSubmissionKeyRef.current = null;
    };
  };

  const openStoryViewerAt = (index = 0) => {
    if (visibleStories.length === 0) return;
    silenceAllFeedMedia(null);
    stopActiveStoryAudio();
    setOpenStoryMenu(false);
    setCurrentStoryIndex(index);
    recordBipInteraction('view_story', { index });
    if (storyViewerModalRef.current) {
      Modal.getOrCreateInstance(storyViewerModalRef.current).show();
    }
  };

  const handleToggleStoryAudio = () => {
    const targetStory = visibleStories[currentStoryIndex];
    const audioEl = storyAudioRef.current;
    const videoEl = storyVideoRef.current;

    if (videoEl && (targetStory?.is_video || targetStory?.isVideo)) {
      videoEl.muted = !videoEl.muted;
      videoEl.play().catch(() => {});
      setStoryAudioPlaying(!videoEl.muted);
      return;
    }

    if (!audioEl) return;
    const src = targetStory?.music_preview_url || targetStory?.musicPreviewUrl || '';
    if (!src) return;

    if (audioEl.src !== src) {
      audioEl.src = src;
      audioEl.load();
    }

    if (audioEl.paused) {
      audioEl.loop = true;
      audioEl
        .play()
        .then(() => setStoryAudioPlaying(true))
        .catch(() => setStoryAudioPlaying(false));
    } else {
      audioEl.pause();
      setStoryAudioPlaying(false);
    }
  };

  const handlePrevStory = () => {
    stopActiveStoryAudio();
    setOpenStoryMenu(false);
    if (currentStoryIndex > 0) {
      setCurrentStoryIndex((prev) => prev - 1);
    }
  };

  const handleNextStory = () => {
    stopActiveStoryAudio();
    setOpenStoryMenu(false);
    if (currentStoryIndex < visibleStories.length - 1) {
      setCurrentStoryIndex((prev) => prev + 1);
    } else if (storyViewerModalRef.current) {
      const inst = Modal.getInstance(storyViewerModalRef.current);
      if (inst) inst.hide();
    }
  };

  const openDeleteModal = (type, id) => {
    setOpenPostMenuId(null);
    setOpenStoryMenu(false);
    setDeleteTarget({ type, id });
    if (confirmDeleteModalRef.current) {
      Modal.getOrCreateInstance(confirmDeleteModalRef.current).show();
    }
  };

  const openReportModal = (type, id, authorId = null, authorName = '') => {
    setOpenPostMenuId(null);
    setOpenStoryMenu(false);
    setReportTarget({ type, id, authorId, authorName });
    setReportReason('Inappropriate content');
    setReportDetails('');
    setReportStatusMsg('');
    setBlockOnReport(false);
    if (reportModalRef.current) {
      Modal.getOrCreateInstance(reportModalRef.current).show();
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!reportTarget.type || !reportTarget.id) return;

    try {
      const res = await fetch(buildApiUrl('/api/reports'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          target_type: reportTarget.type,
          target_id: reportTarget.id,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });

      if (blockOnReport && (reportTarget.authorId || reportTarget.authorName)) {
        await fetch(buildApiUrl('/api/bip/users/block'), {
          method: 'POST',
          credentials: 'include',
          headers: getAuthHeaders(true),
          body: JSON.stringify({
            blocked_user_id: reportTarget.authorId,
            blocked_username: reportTarget.authorName,
          }),
        }).catch(() => {});
        refreshBipData();
      }

      recordBipInteraction('submit_report', {
        target_type: reportTarget.type,
        target_id: reportTarget.id,
        reason: reportReason,
        blocked: blockOnReport,
      });

      if (res.ok || localMode) {
        setReportStatusMsg(
          blockOnReport ? 'Report submitted and user blocked.' : 'Report submitted.'
        );
        setTimeout(() => {
          if (reportModalRef.current) {
            const inst = Modal.getInstance(reportModalRef.current);
            if (inst) inst.hide();
          }
        }, 700);
      } else {
        setReportStatusMsg('Could not submit report.');
      }
    } catch {
      if (localMode) {
        setReportStatusMsg(
          blockOnReport ? 'Report submitted and user blocked.' : 'Report submitted.'
        );
        setTimeout(() => {
          if (reportModalRef.current) {
            const inst = Modal.getInstance(reportModalRef.current);
            if (inst) inst.hide();
          }
        }, 700);
      } else {
        setReportStatusMsg('Could not submit report.');
      }
    }
  };

  const handleExecuteDelete = () => {
    if (confirmDeleteModalRef.current) {
      const inst = Modal.getInstance(confirmDeleteModalRef.current);
      if (inst) inst.hide();
    }

    if (deleteTarget.type === 'story') {
      stopActiveStoryAudio();
      const targetStory = visibleStories[currentStoryIndex];
      if (targetStory?.id) {
        const nextStories = stories.filter((s) => String(s.id) !== String(targetStory.id));
        const nextActivities = [
          { id: Date.now(), type: 'general', text: 'Deleted a story', time: 'Just now' },
          ...activities,
        ];
        fetch(buildApiUrl(`/api/bip/stories/${targetStory.id}`), {
          method: 'DELETE',
          credentials: 'include',
          headers: getAuthHeaders(true),
        })
          .then(() => {
            if (!localMode) refreshBipData();
          })
          .catch(() => {});
        setStories(nextStories);
        if (localMode) {
          writePersistenceValue(storiesStorageKey, JSON.stringify(nextStories));
        }
        setActivities(nextActivities);
        syncSocialState({ activities: nextActivities });
        recordBipInteraction('delete_story', { story_id: targetStory.id });
      }
      if (storyViewerModalRef.current) {
        const inst = Modal.getInstance(storyViewerModalRef.current);
        if (inst) inst.hide();
      }
    } else if (deleteTarget.type === 'post' && deleteTarget.id) {
      const numericId = deleteTarget.id;
      const nextPosts = posts.filter((p) => String(p.id) !== String(numericId));
      const nextActivities = [
        {
          id: Date.now(),
          type: 'general',
          text: 'Deleted a publication',
          time: 'Just now',
        },
        ...activities,
      ];
      fetch(buildApiUrl(`/api/bip/posts/${numericId}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(true),
      })
        .then(() => {
          if (!localMode) refreshBipData();
        })
        .catch(() => {});
      setPosts(nextPosts);
      if (localMode) {
        writePersistenceValue(postsStorageKey, JSON.stringify(nextPosts));
      }
      setActivities(nextActivities);
      syncSocialState({ activities: nextActivities });
      recordBipInteraction('delete_post', { post_id: numericId });
    }

    setDeleteTarget({ type: null, id: null });
  };

  const handleToggleFollow = (authorName) => {
    const isFollowing = Boolean(followingState[authorName]);
    const nextFollowing = { ...followingState, [authorName]: !isFollowing };
    const nextActivities = [
      {
        id: Date.now(),
        type: 'follow',
        target: authorName,
        text: !isFollowing ? `Started following ${authorName}` : `Unfollowed ${authorName}`,
        time: 'Just now',
      },
      ...activities,
    ];
    setFollowingState(nextFollowing);
    setActivities(nextActivities);
    syncSocialState({ following: nextFollowing, activities: nextActivities });
    recordBipInteraction('toggle_follow', { author_name: authorName, following: !isFollowing });
  };

  const handleToggleLike = (postId, authorName) => {
    const isLiked = Boolean(likedState[postId]);
    const nextLiked = { ...likedState, [postId]: !isLiked };
    const nextActivities = [
      {
        id: Date.now(),
        type: 'post_ref',
        targetId: postId,
        text: !isLiked
          ? `Liked a publication by ${authorName}`
          : `Unliked a publication by ${authorName}`,
        time: 'Just now',
      },
      ...activities,
    ];
    setLikedState(nextLiked);
    setActivities(nextActivities);
    syncSocialState({ liked: nextLiked, activities: nextActivities });
    recordBipInteraction('toggle_like', {
      post_id: postId,
      author_name: authorName,
      liked: !isLiked,
    });
  };

  const handleAddComment = (postId, authorName) => {
    const text = (commentDrafts[postId] || '').trim();
    if (!text) return;

    const nextComments = {
      ...commentsByPost,
      [postId]: [
        ...(commentsByPost[postId] || []),
        { author: currentUserHandle, text, time: 'Just now' },
      ],
    };
    const nextActivities = [
      {
        id: Date.now(),
        type: 'post_ref',
        targetId: postId,
        text: `Commented "${text}" on ${authorName}'s post`,
        time: 'Just now',
      },
      ...activities,
    ];

    setCommentsByPost(nextComments);
    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
    setActivities(nextActivities);
    syncSocialState({ comments: nextComments, activities: nextActivities });
    recordBipInteraction('add_comment', { post_id: postId, author_name: authorName, text });
  };

  const handleNavigateActivity = (activity) => {
    recordBipInteraction('navigate_activity', {
      activity_type: activity.type,
      targetId: activity.targetId,
    });
    if (activity.type === 'follow') {
      setCurrentTab('following');
    } else if (activity.type === 'post_ref' && activity.targetId) {
      setCurrentTab('home');
      setTimeout(() => {
        const card = document.getElementById(`postCard${activity.targetId}`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.style.border = '2px solid var(--accent-color)';
          setTimeout(() => {
            card.style.border = '';
          }, 2000);
        }
      }, 100);
    }
  };

  const handleToggleFeedAudio = (postId) => {
    const nextEnabled = !feedAudioEnabled;
    setFeedAudioEnabled(nextEnabled);
    recordBipInteraction('toggle_feed_audio', { post_id: postId, enabled: nextEnabled });
    if (!nextEnabled) {
      silenceAllFeedMedia(null);
      return;
    }
    activateFeedMediaBox(postId, true);
  };

  const activeStory = visibleStories[currentStoryIndex] || null;
  const activeStoryMusicUrl =
    activeStory?.music_preview_url || activeStory?.musicPreviewUrl || '';
  const previewMediaStyle = getTransformCss(
    pan.x,
    pan.y,
    zoomLevel,
    mediaDims.width,
    mediaDims.height,
    containerSize.width,
    containerSize.height
  );

  return (
    <div className="row justify-content-center pb-5 mb-2" ref={feedContainerRef}>
      <style>{`
        .bip-page .form-control,
        .bip-page textarea.form-control,
        .bip-page input.form-control {
          background-color: ${isLight ? '#ffffff' : '#09090b'} !important;
          color: ${isLight ? '#111827' : '#ffffff'} !important;
          -webkit-text-fill-color: ${isLight ? '#111827' : '#ffffff'} !important;
          border-color: ${isLight ? '#cbd5e1' : '#71717a'} !important;
        }
        .bip-page .form-control::placeholder,
        .bip-page textarea.form-control::placeholder,
        .bip-page input.form-control::placeholder {
          color: ${isLight ? '#6b7280' : '#d4d4d8'} !important;
          -webkit-text-fill-color: ${isLight ? '#6b7280' : '#d4d4d8'} !important;
          opacity: 1 !important;
        }
        .bip-page .form-control::-webkit-file-upload-button {
          color: #111827;
          background-color: #f3f4f6;
        }
      `}</style>

      <div className="col-lg-7 col-md-9">
        <div
          className="d-flex overflow-auto py-3 px-2 mb-4 rounded-4 shadow-sm align-items-center gap-3 no-scrollbar border"
          id="stories-bar"
          style={surfaceStyle}
        >
          <div
            className="text-center flex-shrink-0"
            id="addStoryTrigger"
            style={{ cursor: 'pointer' }}
            onClick={() => openComposerModal('story')}
          >
            <div
              className="position-relative rounded-circle p-1 d-flex align-items-center justify-content-center mx-auto mb-1"
              style={{
                width: '64px',
                height: '64px',
                border: '2px dashed var(--accent-color)',
              }}
            >
              {hasValidUserPhoto ? (
                <img
                  src={userPhotoUrl}
                  alt=""
                  className="rounded-circle w-100 h-100 object-fit-cover"
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <div
                  className="rounded-circle w-100 h-100 d-flex align-items-center justify-content-center fw-bold"
                  style={{
                    backgroundColor: isLight ? '#f3f4f6' : '#27272a',
                    color: 'var(--accent-color)',
                  }}
                >
                  {currentUserInitial}
                </div>
              )}
              <div
                className="position-absolute bottom-0 end-0 rounded-circle d-flex align-items-center justify-content-center"
                style={{
                  width: '20px',
                  height: '20px',
                  backgroundColor: isLight ? '#ffffff' : '#111111',
                  border: '2px solid var(--accent-color)',
                }}
              >
                <i
                  className="bi bi-plus"
                  style={{ fontSize: '0.8rem', color: 'var(--accent-color)' }}
                ></i>
              </div>
            </div>
            <small
              className="text-truncate d-block"
              style={{
                fontSize: '0.75rem',
                maxWidth: '64px',
                ...primaryTextStyle,
              }}
            >
              Your Story
            </small>
          </div>

          {visibleStories.length > 0 && (
            <div
              className="text-center flex-shrink-0"
              id="userActiveStoryItem"
              style={{ cursor: 'pointer' }}
              onClick={() => openStoryViewerAt(0)}
            >
              <div
                className="position-relative rounded-circle p-1 d-flex align-items-center justify-content-center mx-auto mb-1"
                style={{
                  width: '64px',
                  height: '64px',
                  border: '2px solid var(--accent-color)',
                  background: 'var(--accent-color)',
                }}
              >
                <div className="rounded-circle p-0.5 w-100 h-100 overflow-hidden bg-dark d-flex align-items-center justify-content-center">
                  {visibleStories[0].media_url || visibleStories[0].mediaUrl ? (
                    <img
                      src={resolveMediaSrc(visibleStories[0].media_url || visibleStories[0].mediaUrl)}
                      alt=""
                      className="rounded-circle w-100 h-100 object-fit-cover"
                    />
                  ) : (
                    <span className="fw-bold text-light" style={{ fontSize: '0.85rem' }}>
                      {String(visibleStories[0].author_name || currentUserInitial)
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
              <small
                className="text-truncate d-block"
                style={{
                  fontSize: '0.75rem',
                  maxWidth: '64px',
                  ...primaryTextStyle,
                }}
              >
                {visibleStories[0].author_name || currentUserHandle}
              </small>
            </div>
          )}
        </div>

        <div id="feed-container">
          {currentTab === 'activity' ? (
            <div className="card rounded-4 shadow-sm p-4 border mb-4" style={surfaceStyle}>
              <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
                My Activity &amp; Interactions
              </h5>
              {activities.length === 0 ? (
                <p className="small mb-0" style={{ ...primaryTextStyle, opacity: 0.85 }}>
                  No recent activities or interactions found.
                </p>
              ) : (
                <ul className="list-unstyled mb-0 d-flex flex-column gap-3">
                  {activities.map((act) => (
                    <li
                      key={act.id}
                      className="d-flex align-items-center justify-content-between pb-2 border-bottom"
                      style={{
                        borderColor: isLight
                          ? 'rgba(0,0,0,0.1)'
                          : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      <div className="d-flex align-items-start gap-3">
                        <i
                          className="bi bi-clock-history fs-5 mt-1"
                          style={{ color: 'var(--accent-color)' }}
                        ></i>
                        <div>
                          <p className="mb-1 small fw-semibold" style={primaryTextStyle}>
                            {act.text}
                          </p>
                          <small style={{ fontSize: '0.7rem', ...mutedTextStyle }}>
                            {act.time}
                          </small>
                        </div>
                      </div>
                      <div className="d-flex align-items-center gap-2">
                        {(act.type === 'follow' || act.type === 'post_ref') && (
                          <button
                            type="button"
                            className="btn btn-sm rounded-circle p-0 d-flex align-items-center justify-content-center shadow-sm"
                            style={{
                              width: '28px',
                              height: '28px',
                              color: 'var(--accent-color)',
                              border: `1px solid ${
                                isLight ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)'
                              }`,
                            }}
                            title="Go to Activity"
                            onClick={() => handleNavigateActivity(act)}
                          >
                            <i className="bi bi-box-arrow-up-right fs-6"></i>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger rounded-circle p-0 d-flex align-items-center justify-content-center shadow-sm"
                          style={{
                            width: '28px',
                            height: '28px',
                          }}
                          title="Delete Activity Item"
                          onClick={() => {
                            const nextActivities = activities.filter((item) => item.id !== act.id);
                            setActivities(nextActivities);
                            syncSocialState({ activities: nextActivities });
                            recordBipInteraction('delete_activity', { activity_id: act.id });
                          }}
                        >
                          <i className="bi bi-trash fs-6"></i>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : visiblePosts.length === 0 ? (
            <div id="noPostsYetMessage" className="text-center py-5" style={mutedTextStyle}>
              <i
                className="bi bi-camera fs-1 d-block mb-2"
                style={{ color: 'var(--accent-color)', opacity: 0.5 }}
              ></i>
              <p className="small" style={mutedTextStyle}>
                {currentTab === 'following'
                  ? 'No posts found in this view.'
                  : 'No posts in your feed yet. Create your first publication using the button below!'}
              </p>
            </div>
          ) : (
            visiblePosts.map((post) => {
              const currentId = post.id;
              const authorName =
                post.author_name && post.author_name !== 'User'
                  ? post.author_name
                  : currentUserHandle;
              const formattedDate = formatSimpleDate(post.created_at);
              const isSelfPost = authorName === currentUserHandle;
              const isFollowing = Boolean(followingState[authorName]);
              const isLiked = Boolean(likedState[currentId]);
              const postComments = commentsByPost[currentId] || [];
              const displayCaption = Object.prototype.hasOwnProperty.call(
                captionOverrides,
                currentId
              )
                ? captionOverrides[currentId]
                : post.caption || '';
              const editCollapseId = `editPost${currentId}`;
              const commentsCollapseId = `commentsPost${currentId}`;
              const isPlayingAudio =
                feedAudioEnabled && String(playingFeedPostId) === String(currentId);
              const mediaSrc = resolveMediaSrc(post.media_url || post.mediaUrl || '');
              const postMusicUrl = post.music_preview_url || post.musicPreviewUrl || '';
              const isMenuOpen = String(openPostMenuId) === String(currentId);

              return (
                <div
                  key={currentId}
                  id={`postCard${currentId}`}
                  className="card rounded-4 shadow-sm mb-4 border bip-post-card"
                  style={surfaceStyle}
                >
                  <div className="card-header bg-transparent border-0 d-flex align-items-center justify-content-between p-3">
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="rounded-circle overflow-hidden d-flex align-items-center justify-content-center fw-bold shadow-sm flex-shrink-0 bip-post-avatar"
                        style={{
                          width: '42px',
                          height: '42px',
                          border: '1.5px solid var(--accent-color)',
                          ...primaryTextStyle,
                        }}
                      >
                        {isSelfPost && hasValidUserPhoto ? (
                          <img
                            src={userPhotoUrl}
                            alt=""
                            className="w-100 h-100 object-fit-cover"
                            onError={() => setAvatarLoadError(true)}
                          />
                        ) : (
                          <span style={{ color: 'var(--accent-color)' }}>
                            {String(authorName).trim().charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="d-flex flex-column justify-content-center">
                        <div className="d-flex align-items-center gap-2 bip-post-name-row">
                          <h6
                            className="fw-bold mb-0 lh-1 bip-post-author"
                            style={{ fontSize: '0.95rem', ...primaryTextStyle }}
                          >
                            {authorName}
                          </h6>
                          {!isSelfPost && (
                            <button
                              type="button"
                              className="btn btn-sm rounded-pill py-0 px-2 follow-btn"
                              style={{
                                fontSize: '0.7rem',
                                backgroundColor: isFollowing
                                  ? 'var(--accent-color)'
                                  : 'transparent',
                                color: isFollowing ? '#111111' : 'var(--accent-color)',
                                borderColor: 'var(--accent-color)',
                              }}
                              onClick={() => handleToggleFollow(authorName)}
                            >
                              {isFollowing ? 'Following' : 'Follow'}
                            </button>
                          )}
                        </div>
                        <div
                          className="d-flex align-items-center gap-1 mt-1 bip-post-meta"
                          style={{
                            fontSize: '0.72rem',
                            lineHeight: 1,
                            ...mutedTextStyle,
                          }}
                        >
                          <span>{formattedDate}</span>
                          {post.music && (
                            <>
                              <span className="mx-1">•</span>
                              <span style={{ color: 'var(--accent-color)' }}>
                                <i className="bi bi-music-note me-1"></i>
                                {post.music}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="position-relative bip-post-menu-wrap">
                      <button
                        type="button"
                        className="btn btn-sm btn-link p-1 border-0"
                        aria-expanded={isMenuOpen}
                        title="Post Options"
                        style={primaryTextStyle}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenPostMenuId((prev) =>
                            String(prev) === String(currentId) ? null : currentId
                          );
                        }}
                      >
                        <i
                          className="bi bi-three-dots-vertical fs-5"
                          style={{ color: 'var(--accent-color)' }}
                        ></i>
                      </button>

                      {isMenuOpen && (
                        <div
                          className="position-absolute end-0 mt-1 py-1 rounded-3 shadow-lg border"
                          style={{
                            minWidth: '175px',
                            zIndex: 1045,
                            backgroundColor: isLight ? '#ffffff' : '#1f1f23',
                            borderColor: isLight
                              ? 'rgba(0,0,0,0.15)'
                              : 'rgba(255,255,255,0.18)',
                          }}
                        >
                          <button
                            type="button"
                            className="w-100 text-start btn btn-sm border-0 bg-transparent px-3 py-2 d-flex align-items-center gap-2"
                            style={primaryTextStyle}
                            data-bs-toggle="collapse"
                            data-bs-target={`#${editCollapseId}`}
                            onClick={() => {
                              setEditDrafts((prev) => ({
                                ...prev,
                                [currentId]: displayCaption,
                              }));
                              setOpenPostMenuId(null);
                            }}
                          >
                            <i
                              className="bi bi-pencil-square"
                              style={{ color: 'var(--accent-color)' }}
                            ></i>
                            <span>Edit Caption</span>
                          </button>
                          <button
                            type="button"
                            className="w-100 text-start btn btn-sm border-0 bg-transparent px-3 py-2 d-flex align-items-center gap-2 text-warning"
                            onClick={() =>
                              openReportModal('post', currentId, post.user_id, authorName)
                            }
                          >
                            <i className="bi bi-flag-fill"></i>
                            <span>Report Post</span>
                          </button>
                          <hr
                            className="my-1"
                            style={{
                              borderColor: isLight
                                ? 'rgba(0,0,0,0.1)'
                                : 'rgba(255,255,255,0.12)',
                            }}
                          />
                          <button
                            type="button"
                            className="w-100 text-start btn btn-sm border-0 bg-transparent px-3 py-2 d-flex align-items-center gap-2 text-danger"
                            onClick={() => openDeleteModal('post', currentId)}
                          >
                            <i className="bi bi-trash3-fill"></i>
                            <span>Delete Post</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {mediaSrc && (
                    <div
                      className="position-relative bg-black overflow-hidden w-100 bip-feed-media-box"
                      data-post-id={currentId}
                      style={{ aspectRatio: '1 / 1', maxHeight: '520px' }}
                    >
                      {post.is_video || post.isVideo ? (
                        <video
                          ref={(el) => {
                            feedVideoRefs.current[currentId] = el;
                          }}
                          src={mediaSrc}
                          className="w-100 h-100 object-fit-cover position-absolute"
                          style={{ top: 0, left: 0 }}
                          controls
                          muted={!isPlayingAudio}
                        />
                      ) : (
                        <img
                          src={mediaSrc}
                          alt=""
                          className="w-100 h-100 object-fit-cover position-absolute"
                          style={{ top: 0, left: 0 }}
                        />
                      )}

                      {(postMusicUrl || post.is_video || post.isVideo) && (
                        <>
                          {postMusicUrl && (
                            <audio
                              ref={(el) => {
                                feedAudioRefs.current[currentId] = el;
                              }}
                              src={postMusicUrl}
                              loop
                            />
                          )}
                          <button
                            type="button"
                            className="btn btn-dark btn-sm rounded-circle position-absolute bottom-0 end-0 m-3 p-0 d-flex align-items-center justify-content-center shadow-sm bip-feed-audio-btn"
                            style={{
                              width: '36px',
                              height: '36px',
                              backgroundColor: 'rgba(0,0,0,0.78)',
                              border: '1px solid rgba(255,255,255,0.28)',
                              zIndex: 10,
                            }}
                            onClick={() => handleToggleFeedAudio(currentId)}
                          >
                            <i
                              className={`bi ${
                                isPlayingAudio ? 'bi-volume-up-fill' : 'bi-volume-mute-fill'
                              } text-light`}
                              style={{ fontSize: '1rem' }}
                            ></i>
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  <div className="card-body py-3">
                    <div className="d-flex align-items-center gap-3 mb-2">
                      <button
                        type="button"
                        className="btn btn-sm p-0 d-flex align-items-center gap-1 fs-5 bip-like-btn"
                        style={{ color: 'inherit' }}
                        onClick={() => handleToggleLike(currentId, authorName)}
                      >
                        <i
                          className={isLiked ? 'bi bi-heart-fill text-danger' : 'bi bi-heart'}
                        ></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm p-0 d-flex align-items-center gap-1 fs-5 bip-comment-toggle-btn"
                        data-bs-toggle="collapse"
                        data-bs-target={`#${commentsCollapseId}`}
                        style={{ color: 'var(--accent-color)' }}
                      >
                        <i className="bi bi-chat"></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm p-0 ms-auto fs-5"
                        style={primaryTextStyle}
                      >
                        <i className="bi bi-bookmark"></i>
                      </button>
                    </div>

                    <div
                      className="fw-bold mb-1"
                      style={{ fontSize: '0.85rem', color: 'var(--accent-color)' }}
                    >
                      {isLiked ? '1 like' : '0 likes'}
                    </div>

                    {displayCaption && (
                      <p
                        id={`captionText${currentId}`}
                        className="card-text mb-2 bip-caption-text"
                        style={{ fontSize: '0.95rem', ...primaryTextStyle }}
                      >
                        <strong className="me-1" style={primaryTextStyle}>
                          {authorName}
                        </strong>
                        <span id={`captionContent${currentId}`}>{displayCaption}</span>
                      </p>
                    )}

                    <div
                      id={editCollapseId}
                      className="collapse pt-2 mt-2 border-top bip-edit-collapse"
                      style={{
                        borderColor: isLight
                          ? 'rgba(0,0,0,0.12)'
                          : 'rgba(255,255,255,0.14)',
                      }}
                    >
                      <label className="form-label small mb-1" style={mutedTextStyle}>
                        Edit Caption
                      </label>
                      <div className="input-group input-group-sm">
                        <input
                          type="text"
                          className="form-control bip-edit-input"
                          style={{ ...inputFieldStyle, fontSize: '0.85rem' }}
                          value={
                            Object.prototype.hasOwnProperty.call(editDrafts, currentId)
                              ? editDrafts[currentId]
                              : displayCaption
                          }
                          onChange={(e) =>
                            setEditDrafts((prev) => ({ ...prev, [currentId]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-sm bip-save-edit-btn"
                          style={{
                            borderColor: 'var(--accent-color)',
                            color: 'var(--accent-color)',
                            backgroundColor: isLight ? '#ffffff' : 'transparent',
                          }}
                          onClick={() => {
                            const val = Object.prototype.hasOwnProperty.call(editDrafts, currentId)
                              ? editDrafts[currentId]
                              : displayCaption;
                            const nextOverrides = { ...captionOverrides, [currentId]: val };
                            setCaptionOverrides(nextOverrides);
                            syncSocialState({ captionOverrides: nextOverrides });
                            recordBipInteraction('edit_caption', {
                              post_id: currentId,
                              caption: val,
                            });
                            if (!localMode) {
                              fetch(buildApiUrl(`/api/bip/posts/${currentId}`), {
                                method: 'PATCH',
                                credentials: 'include',
                                headers: getAuthHeaders(true),
                                body: JSON.stringify({ caption: val }),
                              }).catch(() => {});
                            }
                          }}
                        >
                          Save
                        </button>
                      </div>
                    </div>

                    <div
                      id={commentsCollapseId}
                      className="collapse pt-2 mt-2 border-top bip-comments-collapse"
                      style={{
                        borderColor: isLight
                          ? 'rgba(0,0,0,0.12)'
                          : 'rgba(255,255,255,0.14)',
                      }}
                    >
                      <div
                        className="mb-2 comments-container bip-comments-list"
                        style={{ maxHeight: '150px', overflowY: 'auto' }}
                      >
                        {postComments.length === 0 ? (
                          <small style={mutedTextStyle}>
                            No comments yet. Be the first to comment!
                          </small>
                        ) : (
                          postComments.map((c, cIdx) => (
                            <div
                              key={cIdx}
                              className="d-flex justify-content-between align-items-start mb-1 small"
                            >
                              <div>
                                <strong
                                  style={{ color: 'var(--accent-color)' }}
                                  className="me-1"
                                >
                                  {c.author}
                                </strong>
                                <span style={primaryTextStyle}>{c.text}</span>
                              </div>
                              <span style={{ fontSize: '0.65rem', ...mutedTextStyle }}>
                                {c.time}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="input-group input-group-sm">
                        <input
                          type="text"
                          className="form-control bip-comment-input"
                          placeholder="Add a comment..."
                          style={{ ...inputFieldStyle, fontSize: '0.85rem' }}
                          value={commentDrafts[currentId] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [currentId]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-sm bip-comment-submit-btn"
                          style={{
                            borderColor: 'var(--accent-color)',
                            color: 'var(--accent-color)',
                            backgroundColor: isLight ? '#ffffff' : 'transparent',
                          }}
                          onClick={() => handleAddComment(currentId, authorName)}
                        >
                          <i className="bi bi-send"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {isSubmitting && (
        <div
          id="bipPostingStatusBanner"
          className="bip-posting-toast"
          role="status"
          aria-live="polite"
        >
          <span
            className="spinner-border spinner-border-sm"
            style={{ color: 'var(--accent-color)', width: '0.85rem', height: '0.85rem' }}
            aria-hidden="true"
          ></span>
          <span id="bipPostingStatusText">{postingLabel}</span>
        </div>
      )}

      <div id="bipBottomNav" className="bip-bottom-nav">
        <div className="container d-flex justify-content-center">
          <div
            className="d-flex align-items-center gap-3 p-2 rounded-pill shadow-lg"
            style={{
              backgroundColor: isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(18, 18, 20, 0.92)',
              backdropFilter: 'blur(12px)',
              border: isLight
                ? '1px solid rgba(0, 0, 0, 0.14)'
                : '1px solid rgba(255, 255, 255, 0.16)',
              pointerEvents: 'auto',
            }}
          >
            <button
              type="button"
              id="navHomeBtn"
              className="btn rounded-circle d-flex align-items-center justify-content-center p-0 text-decoration-none shadow-sm"
              style={{
                width: '44px',
                height: '44px',
                backgroundColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                border:
                  currentTab === 'home'
                    ? '1.5px solid var(--accent-color)'
                    : '1px solid rgba(128, 128, 128, 0.25)',
              }}
              title="All Feed Posts"
              onClick={() => {
                silenceAllFeedMedia(null);
                setCurrentTab('home');
              }}
            >
              <i
                className="bi bi-house-door-fill fs-5"
                style={{ color: 'var(--accent-color)' }}
              ></i>
            </button>

            <button
              type="button"
              id="navFollowingBtn"
              className="btn rounded-circle d-flex align-items-center justify-content-center p-0 text-decoration-none shadow-sm"
              style={{
                width: '44px',
                height: '44px',
                backgroundColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                border:
                  currentTab === 'following'
                    ? '1.5px solid var(--accent-color)'
                    : '1px solid rgba(128, 128, 128, 0.25)',
              }}
              title="Following Posts & Stories"
              onClick={() => {
                silenceAllFeedMedia(null);
                setCurrentTab('following');
              }}
            >
              <i className="bi bi-people-fill fs-5" style={{ color: 'var(--accent-color)' }}></i>
            </button>

            <button
              type="button"
              id="navCreatePostBtn"
              className="btn rounded-circle d-flex align-items-center justify-content-center p-0 shadow-sm"
              style={{
                width: '50px',
                height: '50px',
                backgroundColor: 'var(--accent-color)',
                border: 'none',
              }}
              title="Create Feed Post"
              onClick={() => openComposerModal('post')}
            >
              <i className="bi bi-plus-lg fs-4 text-dark fw-bold"></i>
            </button>

            <button
              type="button"
              id="navActivityBtn"
              className="btn rounded-circle d-flex align-items-center justify-content-center p-0 text-decoration-none shadow-sm"
              style={{
                width: '44px',
                height: '44px',
                backgroundColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                border:
                  currentTab === 'activity'
                    ? '1.5px solid var(--accent-color)'
                    : '1px solid rgba(128, 128, 128, 0.25)',
              }}
              title="My Activity & Interactions"
              onClick={() => {
                silenceAllFeedMedia(null);
                setCurrentTab('activity');
              }}
            >
              <i className="bi bi-person-fill fs-5" style={{ color: 'var(--accent-color)' }}></i>
            </button>
          </div>
        </div>
      </div>

      <div
        ref={createPostModalRef}
        className="modal fade"
        id="createPostModal"
        tabIndex="-1"
        aria-labelledby="createPostModalLabel"
        aria-hidden="true"
      >
        <div className="modal-dialog modal-dialog-centered modal-xl">
          <div className="modal-content border shadow-lg rounded-4" style={surfaceStyle}>
            <div
              className="modal-header border-bottom"
              style={{
                borderColor: isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)',
              }}
            >
              <h5
                className="modal-title fw-bold"
                id="modalHeaderTitle"
                style={{ color: 'var(--accent-color)' }}
              >
                {composerMode === 'story' ? 'Create New Story' : 'Create New Publication'}
              </h5>
              <button
                type="button"
                className={`btn-close ${isLight ? '' : 'btn-close-white'}`}
                data-bs-dismiss="modal"
                aria-label="Close"
              ></button>
            </div>
            <div className="modal-body">
              <form id="postForm" onSubmit={handlePostSubmit}>
                <div className="row g-4 align-items-start">
                  <div className="col-lg-5 d-flex flex-column">
                    <div className="mb-3">
                      <div className="d-flex align-items-center justify-content-between mb-1">
                        <label
                          htmlFor="mediaInput"
                          className="form-label small fw-semibold mb-0"
                          style={primaryTextStyle}
                        >
                          <i
                            className="bi bi-film me-1"
                            style={{ color: 'var(--accent-color)' }}
                          ></i>{' '}
                          Attach Photo or Video <span className="text-danger">*</span>
                        </label>
                        {uploadedMediaUrl && (
                          <button
                            type="button"
                            className="btn btn-sm py-0 px-2 text-danger border-0 bg-transparent small fw-semibold"
                            onClick={clearSelectedMedia}
                          >
                            <i className="bi bi-x-circle me-1"></i>Remove
                          </button>
                        )}
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="form-control"
                        id="mediaInput"
                        name="media_file"
                        accept="image/*,video/*"
                        style={inputFieldStyle}
                        onChange={handleMediaFileChange}
                      />
                    </div>

                    {isVideoMedia && (
                      <div className="mb-3" id="muteVideoOption">
                        <div className="form-check form-switch">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id="muteVideoSwitch"
                            checked={isMutedVideo}
                            onChange={(e) => setIsMutedVideo(e.target.checked)}
                          />
                          <label
                            className="form-check-label small"
                            htmlFor="muteVideoSwitch"
                            style={primaryTextStyle}
                          >
                            <i className="bi bi-volume-mute me-1"></i> Mute original video audio
                          </label>
                        </div>
                      </div>
                    )}

                    <div className="mb-3 position-relative bip-music-search-wrap">
                      <label
                        htmlFor="musicSearchInput"
                        className="form-label small fw-semibold"
                        style={primaryTextStyle}
                      >
                        <i
                          className="bi bi-music-note-beamed me-1"
                          style={{ color: 'var(--accent-color)' }}
                        ></i>{' '}
                        Search Song / Famous Artist
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        id="musicSearchInput"
                        placeholder="Type song or artist (e.g., Sunny - Boney M.)"
                        autoComplete="off"
                        style={inputFieldStyle}
                        value={musicSearchQuery}
                        onFocus={() => {
                          if (musicResults.length > 0 && musicSearchQuery !== selectedMusicTrack) {
                            setMusicDropdownOpen(true);
                          }
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMusicSearchQuery(val);
                          if (val !== selectedMusicTrack) {
                            setSelectedMusicTrack('');
                            setSelectedMusicPreviewUrl('');
                          }
                        }}
                      />
                      {musicDropdownOpen && musicResults.length > 0 && (
                        <div
                          id="musicSearchResults"
                          className="list-group position-absolute w-100 shadow-lg mt-1"
                          style={{
                            maxHeight: '190px',
                            overflowY: 'auto',
                            zIndex: 1065,
                          }}
                        >
                          {musicResults.map((song, idx) => {
                            const displayString = `${song.trackName} - ${song.artistName}`;
                            return (
                              <button
                                key={`${song.trackId || idx}`}
                                type="button"
                                className="list-group-item list-group-item-action bip-music-item small text-start"
                                style={{
                                  backgroundColor: isLight ? '#ffffff' : '#18181b',
                                  color: isLight ? '#111827' : '#ffffff',
                                  borderColor: isLight
                                    ? 'rgba(0, 0, 0, 0.12)'
                                    : 'rgba(255, 255, 255, 0.14)',
                                }}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setSelectedMusicTrack(displayString);
                                  setSelectedMusicPreviewUrl(song.previewUrl || '');
                                  setMusicSearchQuery(displayString);
                                  setMusicResults([]);
                                  setMusicDropdownOpen(false);
                                  stopPreviewAudio();
                                }}
                              >
                                <i
                                  className="bi bi-music-note me-2"
                                  style={{ color: 'var(--accent-color)' }}
                                ></i>
                                <strong>{song.trackName}</strong>{' '}
                                <span style={mutedTextStyle}>by {song.artistName}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {uploadedMediaUrl && (
                      <div className="mb-3" id="cropControls">
                        <label
                          className="form-label small d-flex align-items-center justify-content-between"
                          style={primaryTextStyle}
                        >
                          <span>
                            <i
                              className="bi bi-arrows-move me-1"
                              style={{ color: 'var(--accent-color)' }}
                            ></i>{' '}
                            Adjust Position &amp; Zoom
                          </span>
                          <span id="zoomVal" style={{ color: 'var(--accent-color)' }}>
                            {Math.round(zoomLevel)}%
                          </span>
                        </label>
                        <input
                          type="range"
                          className="form-range"
                          id="zoomRange"
                          min="100"
                          max="250"
                          value={zoomLevel}
                          onChange={(e) => {
                            const nextZoom = parseFloat(e.target.value) || 100;
                            setZoomLevel(nextZoom);
                            setPan((prev) =>
                              clampPanOffsets(
                                prev.x,
                                prev.y,
                                nextZoom,
                                mediaDims.width,
                                mediaDims.height,
                                containerSize.width,
                                containerSize.height
                              )
                            );
                          }}
                        />
                        <small className="d-block" style={{ fontSize: '0.72rem', ...mutedTextStyle }}>
                          <i className="bi bi-info-circle me-1"></i> Drag media in the square preview
                          box to reposition.
                        </small>
                      </div>
                    )}

                    <div className="mb-2">
                      <label
                        htmlFor="captionInput"
                        className="form-label small fw-semibold"
                        style={primaryTextStyle}
                      >
                        Caption / Thoughts
                      </label>
                      <textarea
                        className="form-control"
                        id="captionInput"
                        name="caption"
                        rows="3"
                        placeholder="Write your caption or thoughts..."
                        style={{ ...inputFieldStyle, resize: 'none' }}
                        value={captionInput}
                        onChange={(e) => setCaptionInput(e.target.value)}
                      ></textarea>
                    </div>
                  </div>

                  <div className="col-lg-7">
                    <span
                      className="d-block small mb-2 text-uppercase fw-bold"
                      style={{
                        fontSize: '0.7rem',
                        letterSpacing: '0.5px',
                        ...mutedTextStyle,
                      }}
                    >
                      Live Square Preview (1:1)
                    </span>
                    <div
                      className="card rounded-4 border overflow-hidden shadow-sm mx-auto"
                      style={{ ...surfaceStyle, maxWidth: '440px' }}
                    >
                      <div
                        className="p-2 px-3 d-flex align-items-center justify-content-between border-bottom"
                        style={{
                          borderColor: isLight
                            ? 'rgba(0,0,0,0.1)'
                            : 'rgba(255,255,255,0.12)',
                        }}
                      >
                        <div className="d-flex align-items-center gap-2">
                          <div
                            className="rounded-circle overflow-hidden d-flex align-items-center justify-content-center fw-bold"
                            style={{
                              width: '34px',
                              height: '34px',
                              fontSize: '0.82rem',
                              border: '1.5px solid var(--accent-color)',
                              ...primaryTextStyle,
                            }}
                          >
                            {hasValidUserPhoto ? (
                              <img
                                src={userPhotoUrl}
                                alt=""
                                className="w-100 h-100 object-fit-cover"
                                onError={() => setAvatarLoadError(true)}
                              />
                            ) : (
                              <span style={{ color: 'var(--accent-color)' }}>
                                {currentUserInitial}
                              </span>
                            )}
                          </div>
                          <div className="d-flex flex-column">
                            <span
                              className="fw-bold"
                              style={{ fontSize: '0.84rem', ...primaryTextStyle }}
                            >
                              {currentUserHandle}
                            </span>
                            <small
                              id="previewMusic"
                              style={{
                                fontSize: '0.68rem',
                                color: 'var(--accent-color)',
                              }}
                            >
                              {selectedMusicTrack ? (
                                <>
                                  <i className="bi bi-music-note me-1"></i>
                                  {selectedMusicTrack}
                                </>
                              ) : (
                                'Preview Mode'
                              )}
                            </small>
                          </div>
                        </div>

                        {selectedMusicPreviewUrl && (
                          <button
                            type="button"
                            id="previewAudioBtn"
                            className="btn btn-sm rounded-circle p-0 d-flex align-items-center justify-content-center"
                            style={{
                              width: '30px',
                              height: '30px',
                              border: `1px solid ${
                                isLight ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.25)'
                              }`,
                              backgroundColor: isLight ? '#f3f4f6' : '#27272a',
                              color: 'var(--accent-color)',
                            }}
                            title="Toggle Preview Audio"
                            onClick={handleTogglePreviewAudio}
                          >
                            <i
                              className={`bi ${
                                previewAudioPlaying
                                  ? 'bi-volume-up-fill'
                                  : 'bi-volume-mute-fill'
                              }`}
                              style={{ fontSize: '0.9rem' }}
                            ></i>
                          </button>
                        )}
                      </div>

                      <div
                        ref={previewContainerRef}
                        id="previewContainer"
                        className="bg-black d-flex align-items-center justify-content-center overflow-hidden position-relative w-100"
                        style={{
                          aspectRatio: '1 / 1',
                          fontSize: '0.85rem',
                          cursor: uploadedMediaUrl ? 'grab' : 'default',
                          touchAction: 'none',
                          color: '#d4d4d8',
                        }}
                        onMouseDown={handlePreviewMouseDown}
                        onTouchStart={handlePreviewTouchStart}
                        onTouchMove={handlePreviewTouchMove}
                        onTouchEnd={handlePreviewTouchEnd}
                      >
                        {!uploadedMediaUrl ? (
                          'No photo or video selected'
                        ) : isVideoMedia ? (
                          <video
                            id="transformableMedia"
                            src={uploadedMediaUrl}
                            className="position-absolute"
                            style={previewMediaStyle}
                            controls
                            autoPlay
                            muted={isMutedVideo}
                            onLoadedMetadata={(e) => {
                              const measured = measurePreviewContainer();
                              setMediaDims({
                                width: e.currentTarget.videoWidth || measured.width,
                                height: e.currentTarget.videoHeight || measured.height,
                              });
                            }}
                          />
                        ) : (
                          <img
                            id="transformableMedia"
                            src={uploadedMediaUrl}
                            alt=""
                            className="position-absolute"
                            style={previewMediaStyle}
                            draggable={false}
                            onLoad={(e) => {
                              const measured = measurePreviewContainer();
                              setMediaDims({
                                width: e.currentTarget.naturalWidth || measured.width,
                                height: e.currentTarget.naturalHeight || measured.height,
                              });
                            }}
                          />
                        )}
                      </div>

                      <audio
                        ref={previewAudioRef}
                        id="previewAudioPlayer"
                        src={selectedMusicPreviewUrl || undefined}
                        preload="none"
                      />

                      <div className="p-2 px-3">
                        <div
                          className="d-flex gap-2 mb-1"
                          style={{ fontSize: '0.95rem', ...mutedTextStyle }}
                        >
                          <i className="bi bi-heart"></i>
                          <i className="bi bi-chat" style={{ color: 'var(--accent-color)' }}></i>
                          <i className="bi bi-bookmark ms-auto"></i>
                        </div>
                        <div
                          className="small"
                          id="previewCaption"
                          style={{ fontSize: '0.82rem', ...primaryTextStyle }}
                        >
                          {captionInput.trim() !== '' && (
                            <>
                              <strong className="me-1" style={primaryTextStyle}>
                                {currentUserHandle}
                              </strong>
                              {captionInput}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {publishError && (
                  <div className="alert alert-danger py-2 small mt-3 mb-0" role="alert">
                    {publishError}
                  </div>
                )}

                <button
                  type="submit"
                  id="submitBtnText"
                  disabled={isSubmitting}
                  className="btn w-100 fw-bold text-uppercase py-2 mt-4 rounded-pill shadow-sm"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: '#111111',
                    fontSize: '0.85rem',
                  }}
                >
                  {isSubmitting
                    ? composerMode === 'story'
                      ? 'Publishing Story...'
                      : 'Publishing...'
                    : composerMode === 'story'
                    ? 'Publish Story'
                    : 'Publish to BIP'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={storyViewerModalRef}
        className="modal fade bip-story-backdrop"
        id="storyViewerModal"
        tabIndex="-1"
        aria-hidden="true"
      >
        <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '460px' }}>
          <div
            className="modal-content bg-black text-light border-0 shadow-lg position-relative rounded-4 overflow-hidden w-100"
            style={{ height: '680px', maxHeight: '90vh', margin: 'auto' }}
          >
            <div
              className="position-absolute top-0 start-0 end-0 p-3"
              style={{
                background: 'linear-gradient(to bottom, rgba(0,0,0,0.88), transparent)',
                zIndex: 25,
              }}
            >
              <div className="d-flex align-items-center justify-content-between mb-2">
                <div className="d-flex align-items-center gap-2">
                  <div
                    className="rounded-circle overflow-hidden border border-light d-flex align-items-center justify-content-center"
                    style={{ width: '34px', height: '34px' }}
                  >
                    <div
                      id="viewerUserAvatarContainer"
                      className="w-100 h-100 d-flex align-items-center justify-content-center"
                    >
                      {hasValidUserPhoto ? (
                        <img
                          src={userPhotoUrl}
                          alt=""
                          className="w-100 h-100 object-fit-cover"
                          onError={() => setAvatarLoadError(true)}
                        />
                      ) : (
                        <div className="w-100 h-100 bg-secondary d-flex align-items-center justify-content-center text-xs text-light fw-bold">
                          {currentUserInitial}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="fw-bold small text-light" id="viewerUsernameText">
                    {activeStory?.author_name || currentUserHandle}
                  </span>
                  <span
                    className="small bip-story-date"
                    id="viewerTimestampText"
                    style={{ fontSize: '0.72rem' }}
                  >
                    {activeStory?.created_at
                      ? formatSimpleDate(activeStory.created_at)
                      : 'Just now'}
                  </span>
                </div>

                <div className="d-flex align-items-center gap-2">
                  <div className="position-relative bip-story-menu-wrap">
                    <button
                      className="btn btn-link text-light p-1 text-decoration-none"
                      type="button"
                      aria-expanded={openStoryMenu}
                      title="Options"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenStoryMenu((prev) => !prev);
                      }}
                    >
                      <i className="bi bi-three-dots-vertical fs-5"></i>
                    </button>
                    {openStoryMenu && (
                      <div
                        className="position-absolute end-0 mt-1 py-1 rounded-3 shadow-lg border"
                        style={{
                          minWidth: '165px',
                          zIndex: 40,
                          backgroundColor: '#1f1f23',
                          borderColor: 'rgba(255,255,255,0.2)',
                        }}
                      >
                        <button
                          type="button"
                          className="w-100 text-start btn btn-sm border-0 bg-transparent px-3 py-2 text-warning d-flex align-items-center gap-2"
                          onClick={() =>
                            openReportModal(
                              'story',
                              activeStory?.id,
                              activeStory?.user_id,
                              activeStory?.author_name
                            )
                          }
                        >
                          <i className="bi bi-flag-fill"></i>
                          <span>Report Story</span>
                        </button>
                        <button
                          type="button"
                          id="deleteStoryOptionBtn"
                          className="w-100 text-start btn btn-sm border-0 bg-transparent px-3 py-2 text-danger d-flex align-items-center gap-2"
                          onClick={() => openDeleteModal('story', activeStory?.id)}
                        >
                          <i className="bi bi-trash"></i>
                          <span>Delete Story</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    data-bs-dismiss="modal"
                    aria-label="Close"
                  ></button>
                </div>
              </div>
            </div>

            <div className="modal-body p-0 d-flex align-items-center justify-content-center position-relative h-100 bg-dark">
              <div
                id="storyMediaContent"
                className="w-100 d-flex align-items-center justify-content-center position-relative overflow-hidden bg-black"
                style={{
                  color: '#d4d4d8',
                  aspectRatio: '1 / 1',
                  maxHeight: '420px',
                }}
              >
                {activeStory ? (
                  <>
                    {activeStory.is_video || activeStory.isVideo ? (
                      <video
                        ref={storyVideoRef}
                        src={resolveMediaSrc(activeStory.media_url || activeStory.mediaUrl)}
                        className="w-100 h-100 object-fit-cover position-absolute"
                        style={{ top: 0, left: 0 }}
                        controls
                        autoPlay
                        muted={Boolean(activeStory.is_muted || activeStory.isMuted)}
                      />
                    ) : (
                      <img
                        src={resolveMediaSrc(activeStory.media_url || activeStory.mediaUrl)}
                        alt=""
                        className="w-100 h-100 object-fit-cover position-absolute"
                        style={{ top: 0, left: 0 }}
                      />
                    )}
                  </>
                ) : (
                  <span className="small">No active story</span>
                )}
              </div>

              {(activeStoryMusicUrl || activeStory?.is_video || activeStory?.isVideo) && (
                <>
                  {activeStoryMusicUrl && (
                    <audio ref={storyAudioRef} src={activeStoryMusicUrl} preload="auto" loop />
                  )}
                  <button
                    type="button"
                    id="storyAudioToggleBtn"
                    className="btn btn-dark rounded-circle position-absolute bottom-0 end-0 m-3 p-0 d-flex align-items-center justify-content-center shadow"
                    style={{
                      width: '40px',
                      height: '40px',
                      backgroundColor: 'rgba(0,0,0,0.85)',
                      border: '1px solid rgba(255,255,255,0.35)',
                      zIndex: 30,
                    }}
                    title={storyAudioPlaying ? 'Mute Story Audio' : 'Play Story Audio'}
                    onClick={handleToggleStoryAudio}
                  >
                    <i
                      className={`bi ${
                        storyAudioPlaying ? 'bi-volume-up-fill' : 'bi-volume-mute-fill'
                      } text-light`}
                      style={{ fontSize: '1.05rem' }}
                    ></i>
                  </button>
                </>
              )}

              {activeStory &&
                ((activeStory.caption || '').trim() !== '' ||
                  (activeStory.music || '') !== '') && (
                  <div
                    id="storyFooterContent"
                    className="position-absolute bottom-0 start-0 end-0 p-3 pe-5 text-center"
                    style={{
                      background: 'linear-gradient(to top, rgba(0,0,0,0.92), transparent)',
                      zIndex: 20,
                    }}
                  >
                    <div
                      id="storyCaptionText"
                      className="text-light small mb-1"
                      style={{ fontSize: '0.88rem' }}
                    >
                      {activeStory.caption || ''}
                    </div>
                    <div
                      id="storyMusicText"
                      className="small"
                      style={{ fontSize: '0.74rem', color: 'var(--accent-color)' }}
                    >
                      {activeStory.music ? (
                        <>
                          <i className="bi bi-music-note-beamed me-1"></i>
                          {activeStory.music}
                        </>
                      ) : (
                        ''
                      )}
                    </div>
                  </div>
                )}

              <button
                type="button"
                id="prevStoryBtn"
                className="btn position-absolute start-0 top-50 translate-middle-y text-light bg-dark bg-opacity-50 rounded-circle ms-2 d-flex align-items-center justify-content-center"
                style={{ width: '40px', height: '40px', border: 'none', zIndex: 25 }}
                title="Previous Story"
                onClick={handlePrevStory}
              >
                <i className="bi bi-chevron-left fs-5"></i>
              </button>

              <button
                type="button"
                id="nextStoryBtn"
                className="btn position-absolute end-0 top-50 translate-middle-y text-light bg-dark bg-opacity-50 rounded-circle me-2 d-flex align-items-center justify-content-center"
                style={{ width: '40px', height: '40px', border: 'none', zIndex: 25 }}
                title="Next Story"
                onClick={handleNextStory}
              >
                <i className="bi bi-chevron-right fs-5"></i>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={reportModalRef}
        className="modal fade"
        id="reportModal"
        tabIndex="-1"
        aria-hidden="true"
        style={{ zIndex: 1065 }}
      >
        <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '400px' }}>
          <div className="modal-content shadow-lg rounded-4 p-4 border" style={surfaceStyle}>
            <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
              Report {reportTarget.type === 'story' ? 'Story' : 'Post'}
            </h5>
            {reportStatusMsg && (
              <div className="alert alert-info py-2 small">{reportStatusMsg}</div>
            )}
            <form onSubmit={handleSubmitReport}>
              <div className="mb-3">
                <label className="form-label small fw-semibold" style={primaryTextStyle}>
                  Reason
                </label>
                <select
                  className="form-select"
                  style={inputFieldStyle}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                >
                  <option value="Inappropriate content">Inappropriate content</option>
                  <option value="Offensive or abusive behavior">Offensive or abusive behavior</option>
                  <option value="Improper promotion or spam">Improper promotion or spam</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold" style={primaryTextStyle}>
                  Details
                </label>
                <textarea
                  className="form-control"
                  rows="3"
                  style={inputFieldStyle}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                ></textarea>
              </div>
              {reportTarget.authorName && reportTarget.authorName !== currentUserHandle && (
                <div className="form-check mb-3">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="blockAuthorCheckbox"
                    checked={blockOnReport}
                    onChange={(e) => setBlockOnReport(e.target.checked)}
                  />
                  <label
                    className="form-check-label small"
                    htmlFor="blockAuthorCheckbox"
                    style={primaryTextStyle}
                  >
                    Block {reportTarget.authorName} (bilateral block)
                  </label>
                </div>
              )}
              <div className="d-flex gap-2 justify-content-end">
                <button
                  type="button"
                  className="btn btn-sm btn-secondary rounded-pill px-3"
                  data-bs-dismiss="modal"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-sm fw-bold rounded-pill px-4"
                  style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div
        ref={confirmDeleteModalRef}
        className="modal fade"
        id="confirmDeleteModal"
        tabIndex="-1"
        aria-hidden="true"
        style={{ zIndex: 1060 }}
      >
        <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '360px' }}>
          <div className="modal-content shadow-lg rounded-4 p-4 text-center border" style={surfaceStyle}>
            <div
              className="mb-3 mx-auto d-flex align-items-center justify-content-center rounded-circle"
              style={{
                width: '50px',
                height: '50px',
                backgroundColor: 'rgba(220, 53, 69, 0.15)',
                border: '1px solid rgba(220, 53, 69, 0.3)',
              }}
            >
              <i className="bi bi-trash3-fill text-danger fs-4"></i>
            </div>
            <h5 className="fw-bold mb-2" id="confirmDeleteTitle" style={primaryTextStyle}>
              {deleteTarget.type === 'story' ? 'Delete Story' : 'Delete Publication'}
            </h5>
            <p
              className="small mb-4"
              id="confirmDeleteText"
              style={{ ...mutedTextStyle, lineHeight: 1.5 }}
            >
              {deleteTarget.type === 'story'
                ? 'Are you sure you want to delete this story? This action cannot be undone.'
                : 'Are you sure you want to delete this publication? This action cannot be undone.'}
            </p>
            <div className="d-flex gap-2 justify-content-center">
              <button
                type="button"
                className="btn btn-sm w-50 rounded-pill py-2"
                data-bs-dismiss="modal"
                style={{
                  ...primaryTextStyle,
                  backgroundColor: isLight ? '#f3f4f6' : '#27272a',
                  border: `1px solid ${isLight ? '#cbd5e1' : '#52525b'}`,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirmDeleteBtn"
                className="btn btn-sm w-50 rounded-pill py-2 fw-bold text-dark"
                style={{ backgroundColor: 'var(--accent-color)' }}
                onClick={handleExecuteDelete}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={validationAlertModalRef}
        className="modal fade"
        id="validationAlertModal"
        tabIndex="-1"
        aria-hidden="true"
        style={{ zIndex: 1070 }}
      >
        <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '360px' }}>
          <div className="modal-content shadow-lg rounded-4 p-4 text-center border" style={surfaceStyle}>
            <div
              className="mb-3 mx-auto d-flex align-items-center justify-content-center rounded-circle"
              style={{
                width: '50px',
                height: '50px',
                backgroundColor: 'rgba(255, 193, 7, 0.15)',
                border: '1px solid rgba(255, 193, 7, 0.3)',
              }}
            >
              <i
                className="bi bi-exclamation-triangle-fill fs-4"
                style={{ color: 'var(--accent-color)' }}
              ></i>
            </div>
            <h5 className="fw-bold mb-2" style={primaryTextStyle}>
              Media Required
            </h5>
            <p className="small mb-4" style={{ ...mutedTextStyle, lineHeight: 1.5 }}>
              Please select a photo or video file to publish your content.
            </p>
            <button
              type="button"
              className="btn btn-sm w-100 rounded-pill py-2 fw-bold text-dark"
              style={{ backgroundColor: 'var(--accent-color)' }}
              data-bs-dismiss="modal"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
