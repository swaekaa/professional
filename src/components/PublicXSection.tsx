import { useState, useEffect, useCallback } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { XIcon } from './Icons';
import { personal, xPosts } from '../data/portfolio';

type Post = (typeof xPosts)[0] & { timestamp?: number };

const CACHE_KEY = `x_live_feed_v1_${personal.xHandle.replace('@', '')}`;

function decodeHtmlDescription(html: string): string {
  const normalized = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<p[^>]*>/gi, '');

  const doc = new DOMParser().parseFromString(normalized, 'text/html');
  // Remove image-only anchor wrappers injected by FxTwitter RSS
  doc.querySelectorAll('a').forEach((a) => {
    if (a.querySelector('img') && !a.textContent?.trim()) {
      a.remove();
    }
  });
  return (doc.body.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function loadCachedFeed(): { posts?: Post[]; avatar?: string; bio?: string } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.posts) && parsed.posts.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export default function PublicXSection() {
  const cleanHandle = personal.xHandle.replace('@', '');
  const initialCache = loadCachedFeed();

  const [posts, setPosts] = useState<Post[]>(initialCache?.posts || xPosts.slice(0, 3));
  const [avatar, setAvatar] = useState<string>(initialCache?.avatar || personal.avatar);
  const [bio, setBio] = useState<string>(initialCache?.bio || personal.xBio);
  const [isSyncing, setIsSyncing] = useState<boolean>(!initialCache?.posts);

  const syncLiveFeed = useCallback(async (isCancelled: () => boolean) => {
    const feedPromise = (async () => {
      const feedRes = await fetch(`https://fxtwitter.com/${cleanHandle}/feed.xml`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      });
      if (!feedRes.ok) return null;

      const xmlText = await feedRes.text();
      const xmlDoc = new DOMParser().parseFromString(xmlText, 'text/xml');
      const channelAvatar = xmlDoc.querySelector('channel > image > url')?.textContent?.trim();
      const items = Array.from(xmlDoc.querySelectorAll('channel > item'));

      const parsedPosts: Post[] = items.map((item, idx) => {
        const link = item.querySelector('link')?.textContent?.trim() || personal.x;
        const pubDate = item.querySelector('pubDate')?.textContent?.trim() || '';
        const desc = item.querySelector('description')?.textContent || '';
        const text = decodeHtmlDescription(desc);

        const timestamp = pubDate ? new Date(pubDate).getTime() : 0;
        let formattedDate = 'Recent';
        if (pubDate && !Number.isNaN(timestamp) && timestamp > 0) {
          formattedDate = new Date(timestamp).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          });
        }

        return {
          id: `live-x-${link.split('/').pop() || idx}`,
          timestamp: Number.isNaN(timestamp) ? 0 : timestamp,
          date: formattedDate,
          handle: personal.xHandle,
          author: personal.name,
          avatar: channelAvatar || personal.avatar,
          text,
          url: link,
        };
      });

      parsedPosts.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      const top3 = parsedPosts.filter((p) => p.text.length > 0).slice(0, 3);
      return { top3, channelAvatar };
    })();

    const userPromise = (async () => {
      const userRes = await fetch(`https://api.fxtwitter.com/${cleanHandle}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      });
      if (!userRes.ok) return null;
      const userData = await userRes.json();
      return userData?.user || null;
    })();

    const [feedResult, userResult] = await Promise.allSettled([feedPromise, userPromise]);
    if (isCancelled()) return;

    let nextPosts: Post[] | undefined;
    let nextAvatar: string | undefined;
    let nextBio: string | undefined;

    if (feedResult.status === 'fulfilled' && feedResult.value) {
      const { top3, channelAvatar } = feedResult.value;
      if (top3.length > 0) {
        nextPosts = top3;
        setPosts(top3);
      }
      if (channelAvatar) {
        nextAvatar = channelAvatar;
        setAvatar(channelAvatar);
      }
    }

    if (userResult.status === 'fulfilled' && userResult.value) {
      const user = userResult.value;
      if (user.description) {
        const remoteBio: string = user.description;
        const isSelfDeprecating =
          remoteBio.toLowerCase().includes('very avg') ||
          remoteBio.toLowerCase().includes('avg comp science');
        if (!isSelfDeprecating) {
          nextBio = remoteBio;
          setBio(remoteBio);
        }
      }
      if (user.avatar_url) {
        const highRes = user.avatar_url.replace('_normal', '_400x400');
        nextAvatar = highRes;
        setAvatar(highRes);
      }
    }

    setIsSyncing(false);

    if (nextPosts || nextAvatar || nextBio) {
      try {
        const prev = loadCachedFeed() || {};
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            posts: nextPosts || prev.posts,
            avatar: nextAvatar || prev.avatar,
            bio: nextBio || prev.bio,
            updatedAt: Date.now(),
          })
        );
      } catch {
        // Ignore storage errors
      }
    }
  }, [cleanHandle]);

  // Sync on mount, on tab focus, and every 2 minutes so new posts show up automatically
  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;

    syncLiveFeed(isCancelled);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLiveFeed(isCancelled);
      }
    };

    const interval = window.setInterval(() => syncLiveFeed(isCancelled), 120000);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncLiveFeed]);

  return (
    <section id="public" className="py-10 border-b border-[#181818] animate-fade-in scroll-mt-16">
      {/* Header with Accent Color */}
      <div className="flex items-center justify-between mb-5 font-mono text-[12px]">
        <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--accent)' }}>
          <span className="uppercase tracking-wider">public</span>
          <span className="text-[#888888] font-normal text-[11px]">· {personal.xHandle}</span>
        </div>
        <a
          href={personal.x}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#AAAAAA] hover:text-white flex items-center gap-1.5 transition-colors font-medium"
        >
          <span>x.com/{personal.xHandle.replace('@', '')}</span>
          <ArrowUpRight size={13} />
        </a>
      </div>

      {/* Author Profile Banner Card with Authentic Profile Picture from X */}
      <div className="bg-[#090909] border border-[#1A1A1A] rounded-xl p-4 sm:p-5 mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border border-[#2A2A2A] bg-black">
            <img
              src={avatar || personal.avatar}
              alt={personal.name}
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[16px] font-bold text-white leading-tight">
                {personal.name}
              </h3>
              <span className="text-[12px] font-mono text-[#888888]">
                {personal.xHandle}
              </span>
            </div>
            <p className="text-[13px] text-white font-normal mt-0.5 leading-snug whitespace-pre-line">
              {bio || personal.xBio}
            </p>
          </div>
        </div>

        <a
          href={personal.x}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white text-black hover:bg-[#E5E5E5] rounded-full font-mono text-[12px] font-bold transition-all shrink-0 cursor-pointer shadow-xs"
        >
          <XIcon size={12} />
          <span>Follow {personal.xHandle}</span>
        </a>
      </div>

      {/* Curated Feed of Most Recent 3 Posts (No Metrics) */}
      <div className="space-y-4">
        {isSyncing
          ? [0, 1, 2].map((skeletonIdx) => (
              <div
                key={`x-skeleton-${skeletonIdx}`}
                className="bg-[#080808] border border-[#1A1A1A] rounded-xl p-4 sm:p-5 space-y-3 animate-pulse"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#181818]" />
                  <div className="h-3.5 w-40 rounded bg-[#181818]" />
                </div>
                <div className="space-y-2 pl-0 sm:pl-10">
                  <div className="h-3.5 w-full rounded bg-[#141414]" />
                  <div className="h-3.5 w-4/5 rounded bg-[#141414]" />
                </div>
              </div>
            ))
          : posts.map((post) => (
          <article
            key={post.id}
            className="bg-[#080808] border border-[#1A1A1A] hover:border-[#282828] rounded-xl p-4 sm:p-5 transition-all duration-200"
          >
            {/* Post Header */}
            <div className="flex items-start justify-between gap-3 mb-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 border border-[#222222] bg-black">
                  <img
                    src={avatar || personal.avatar}
                    alt={post.author}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] font-bold text-white">
                      {post.author}
                    </span>
                    <span className="text-[12px] font-mono text-[#777777]">
                      {post.handle}
                    </span>
                    <span className="text-[#444444] text-[11px]">·</span>
                    <span className="text-[12px] font-mono text-[#888888]">
                      {post.date}
                    </span>
                  </div>
                </div>
              </div>

              <a
                href={post.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#666666] hover:text-white transition-colors p-1"
                aria-label="View on X"
              >
                <XIcon size={14} />
              </a>
            </div>

            {/* Post Text */}
            <div className="text-[15px] text-white leading-relaxed whitespace-pre-line font-normal pl-0 sm:pl-10">
              {post.text}
            </div>

            {/* Footer with Single Clean "View on X" Link (Zero Metrics / No counts) */}
            <div className="flex items-center justify-end pt-3 mt-3 border-t border-[#141414] pl-0 sm:pl-10">
              <a
                href={post.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#AAAAAA] hover:text-white flex items-center gap-1 text-[11.5px] font-mono transition-colors"
              >
                <span>View on X</span>
                <ArrowUpRight size={12} />
              </a>
            </div>
            </article>
          ))}
      </div>
    </section>
  );
}
