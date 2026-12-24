declare module 'yt-search' {
  interface VideoSearchResult {
    title: string;
    url: string;
    seconds?: number;
    author?: { name?: string };
  }
  interface SearchResult {
    videos: VideoSearchResult[];
  }
  export default function ytSearch(query: string): Promise<SearchResult>;
}
