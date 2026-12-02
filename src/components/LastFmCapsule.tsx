import { useState, useEffect } from 'react';
import { Disc3 } from 'lucide-react';
import { personal } from '../data/portfolio';

interface TrackInfo {
  name: string;
  artist: string;
  album: string;
  image: string;
  url: string;
  nowPlaying: boolean;
}

interface LastFmImage {
  '#text'?: string;
  size?: string;
}

interface RawLastFmTrack {
  name?: string;
  url?: string;
  album?: { '#text'?: string };
  artist?: { '#text'?: string; name?: string };
  image?: LastFmImage[];
  '@attr'?: { nowplaying?: string };
}

const LASTFM_USER = personal.lastfmUsername || 'moanturtle';
const PROFILE_URL = personal.lastfm || `https://www.last.fm/user/${LASTFM_USER}`;
const CUSTOM_API_KEY = import.meta.env.VITE_LASTFM_API_KEY as string | undefined;

function parseRawTrack(raw: RawLastFmTrack | null | undefined): TrackInfo | null {
  if (!raw || !raw.name) return null;

  const imageObj = Array.isArray(raw.image)
    ? raw.image.find((i) => i.size === 'medium') ||
      raw.image.find((i) => i.size === 'large') ||
      raw.image[0]
    : null;

  const rawImage = imageObj?.['#text'] || '';
  const image = rawImage.includes('2a96cbd8b46e442fc41c2b86b821562f') ? '' : rawImage;

  return {
    name: raw.name,
    artist: raw.artist?.['#text'] || raw.artist?.name || 'Unknown Artist',
    album: raw.album?.['#text'] || '',
    image,
    url: raw.url || PROFILE_URL,
    nowPlaying: raw['@attr']?.nowplaying === 'true',
  };
}

export default function LastFmCapsule() {
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const fetchFromProxy = async (): Promise<TrackInfo | null> => {
      try {
        const res = await fetch(
          `https://lastfm-last-played.biancarosa.com.br/${encodeURIComponent(LASTFM_USER)}/latest-song`,
          { cache: 'no-store', signal: AbortSignal.timeout(6000) }
        );
        if (!res.ok) return null;
        const data = await res.json();
        return parseRawTrack(data?.track);
      } catch {
        return null;
      }
    };

    const fetchFromOfficialApi = async (): Promise<TrackInfo | null> => {
      if (!CUSTOM_API_KEY) return null;
      try {
        const res = await fetch(
          `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${encodeURIComponent(
            LASTFM_USER
          )}&api_key=${encodeURIComponent(CUSTOM_API_KEY)}&format=json&limit=1`,
          { cache: 'no-store', signal: AbortSignal.timeout(6000) }
        );
        if (!res.ok) return null;
        const data = await res.json();
        const raw = Array.isArray(data?.recenttracks?.track)
          ? data.recenttracks.track[0]
          : data?.recenttracks?.track;
        return parseRawTrack(raw);
      } catch {
        return null;
      }
    };

    const fetchRecentTrack = async () => {
      try {
        const parsed = (await fetchFromProxy()) || (await fetchFromOfficialApi());
        if (!cancelled && parsed) {
          setTrack(parsed);
        }
      } catch {
        // Keep last loaded track on transient network errors
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    fetchRecentTrack();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchRecentTrack();
      }
    };

    // Poll every 25 seconds for new scrobbles and refresh when returning to tab
    const interval = window.setInterval(fetchRecentTrack, 25000);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const displayTrack: TrackInfo = track ?? {
    name: isLoading ? 'Syncing Last.fm...' : `Last.fm · @${LASTFM_USER}`,
    artist: isLoading ? LASTFM_USER : 'View scrobbles',
    album: '',
    image: '',
    url: PROFILE_URL,
    nowPlaying: false,
  };

  return (
    <>
      {/* Desktop Floating Capsule Bar (Top-Right) */}
      <aside
        aria-label="Last.fm recently played"
        className="hidden md:block fixed top-4 right-6 z-40 select-none animate-fade-in"
      >
        <a
          href={displayTrack.url}
          target="_blank"
          rel="noopener noreferrer"
          data-music={displayTrack.nowPlaying ? 'now playing' : 'recent song'}
          title={
            track
              ? `${displayTrack.name} by ${displayTrack.artist} on Last.fm`
              : `Last.fm profile (@${LASTFM_USER})`
          }
          className="group flex items-center gap-2 h-8 pl-1.5 pr-3 max-w-[340px] rounded-full bg-[#090909]/90 hover:bg-[#121212] border border-[#222222] hover:border-[#383838] backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.6)] transition-all duration-200 cursor-pointer"
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent)')}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#222222')}
        >
          {/* Album Art / Spinning Vinyl Thumbnail */}
          <div className="relative w-5 h-5 rounded-full overflow-hidden shrink-0 border border-[#2A2A2A] bg-[#141414] flex items-center justify-center">
            {displayTrack.image ? (
              <img
                src={displayTrack.image}
                alt={displayTrack.album || displayTrack.name}
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${
                  displayTrack.nowPlaying ? 'animate-[spin_8s_linear_infinite]' : ''
                }`}
              />
            ) : (
              <Disc3
                size={11}
                className={`text-[#AAAAAA] group-hover:text-white transition-colors ${
                  isLoading ? 'animate-spin' : ''
                }`}
              />
            )}
          </div>

          {/* Track Title and Artist (Truncated) */}
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span className="text-[11.5px] font-semibold text-white truncate leading-none group-hover:text-white transition-colors">
              {displayTrack.name}
            </span>
            <span className="text-[10.5px] text-[#AAAAAA] truncate font-normal leading-none shrink-0 max-w-[130px]">
              · {displayTrack.artist}
            </span>
          </div>

          {/* Status Indicator */}
          {displayTrack.nowPlaying ? (
            <div className="flex items-end gap-[1.5px] h-2.5 w-2.5 shrink-0 ml-0.5" title="Now Playing">
              <span
                className="w-[2px] rounded-full animate-music-bar-1"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span
                className="w-[2px] rounded-full animate-music-bar-2"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span
                className="w-[2px] rounded-full animate-music-bar-3"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            </div>
          ) : (
            <div className="flex items-center gap-1 shrink-0">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              <span className="font-mono text-[9px] text-[#888888] group-hover:text-[#CCCCCC] uppercase tracking-wider transition-colors">
                {isLoading ? 'sync' : track ? 'recent' : 'last.fm'}
              </span>
            </div>
          )}
        </a>
      </aside>

      {/* Mobile Inline Capsule: cleanly nested without header overlap */}
      <div className="md:hidden pt-3 pb-1 flex justify-center select-none animate-fade-in">
        <a
          href={displayTrack.url}
          target="_blank"
          rel="noopener noreferrer"
          data-music={displayTrack.nowPlaying ? 'now playing' : 'recent song'}
          title={
            track
              ? `${displayTrack.name} by ${displayTrack.artist} on Last.fm`
              : `Last.fm profile (@${LASTFM_USER})`
          }
          className="group flex items-center gap-2 h-7 pl-1.5 pr-3 max-w-[300px] rounded-full bg-[#0C0C0C] border border-[#222222] shadow-sm transition-all cursor-pointer"
        >
          <div className="relative w-4.5 h-4.5 rounded-full overflow-hidden shrink-0 border border-[#2A2A2A] bg-[#141414] flex items-center justify-center">
            {displayTrack.image ? (
              <img
                src={displayTrack.image}
                alt={displayTrack.album || displayTrack.name}
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${
                  displayTrack.nowPlaying ? 'animate-[spin_8s_linear_infinite]' : ''
                }`}
              />
            ) : (
              <Disc3 size={10} className={`text-[#AAAAAA] ${isLoading ? 'animate-spin' : ''}`} />
            )}
          </div>
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span className="text-[11px] font-semibold text-white truncate leading-none">
              {displayTrack.name}
            </span>
            <span className="text-[10px] text-[#AAAAAA] truncate font-normal leading-none shrink-0 max-w-[100px]">
              · {displayTrack.artist}
            </span>
          </div>
          {displayTrack.nowPlaying ? (
            <div className="flex items-end gap-[1px] h-2 w-2 shrink-0">
              <span className="w-[1.5px] rounded-full animate-music-bar-1" style={{ backgroundColor: 'var(--accent)' }} />
              <span className="w-[1.5px] rounded-full animate-music-bar-2" style={{ backgroundColor: 'var(--accent)' }} />
              <span className="w-[1.5px] rounded-full animate-music-bar-3" style={{ backgroundColor: 'var(--accent)' }} />
            </div>
          ) : (
            <span className="font-mono text-[8.5px] text-[#888888] uppercase tracking-wider">
              {isLoading ? 'sync' : track ? 'music' : 'last.fm'}
            </span>
          )}
        </a>
      </div>
    </>
  );
}
