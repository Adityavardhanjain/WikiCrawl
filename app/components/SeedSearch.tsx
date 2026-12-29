'use client';

import { useState, useRef, useEffect, useId } from 'react';

interface SearchResult {
  title: string;
}

interface SeedSearchProps {
  onSearch: (title: string) => void;
  isLoading: boolean;
}

export function SeedSearch({ onSearch, isLoading }: SeedSearchProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isSearching, setIsSearching] = useState(false);
  const [searchUnavailable, setSearchUnavailable] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<NodeJS.Timeout>();
  const requestControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const selectionCommittedRef = useRef(false);
  const cacheRef = useRef<Map<string, SearchResult[]>>(new Map());
  const listboxId = useId();

  const trimmedQuery = query.trim();
  // Only treat the search as "empty" once a real response confirms it, never while still loading.
  const showBusyState = !isSearching && trimmedQuery.length > 0 && searchUnavailable;
  const showEmptyState = !isSearching && trimmedQuery.length > 0 && suggestions.length === 0 && !searchUnavailable;
  const optionCount = showEmptyState ? 1 : suggestions.length;
  const listVisible = showSuggestions && (suggestions.length > 0 || showEmptyState || showBusyState);

  useEffect(() => {
    const trimmed = query.trim();
    setSearchUnavailable(false);

    if (trimmed.length < 1) {
      requestControllerRef.current?.abort();
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setSuggestions(cached);
      if (!selectionCommittedRef.current) setShowSuggestions(true);
      setIsSearching(false);
      return;
    }

    const cachedPrefix = Array.from(cacheRef.current.entries())
      .filter(([key]) => trimmed.toLowerCase().startsWith(key))
      .sort(([a], [b]) => b.length - a.length)[0]?.[1];

    if (cachedPrefix) {
      setSuggestions(cachedPrefix.filter(({ title }) =>
        title.toLowerCase().includes(trimmed.toLowerCase())
      ));
      if (!selectionCommittedRef.current) setShowSuggestions(true);
    }

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    requestControllerRef.current?.abort();
    const requestId = ++requestIdRef.current;
    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      requestControllerRef.current = controller;

      try {
        const response = await fetch(
          `/api/wikipedia/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal, headers: { Accept: 'application/json' } }
        );

        if (!response.ok) {
          if (response.status === 429 || response.status === 503) {
            if (requestId === requestIdRef.current) {
              setIsSearching(false);
              setSearchUnavailable(true);
            }
            return;
          }

          throw new Error(`Search failed: ${response.status}`);
        }

        const data = await response.json() as SearchResult[];
        if (requestId === requestIdRef.current) {
          cacheRef.current.set(cacheKey, data);
          setSuggestions(data);
          setIsSearching(false);
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
        console.error('Search error:', error);
        if (requestId === requestIdRef.current) {
          setSuggestions([]);
          setIsSearching(false);
        }
      }
    }, 200);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      requestControllerRef.current?.abort();
    };
  }, [query]);

  const handleSelect = (title: string) => {
    selectionCommittedRef.current = true;
    setQuery(title);
    setShowSuggestions(false);
    setHighlightedIndex(-1);
    onSearch(title);
  };

  const resolveSubmission = () => {
    if (showBusyState) return;

    if (highlightedIndex >= 0) {
      if (showEmptyState) {
        handleSelect(trimmedQuery);
      } else if (suggestions[highlightedIndex]) {
        handleSelect(suggestions[highlightedIndex].title);
      }
      return;
    }
    if (!trimmedQuery) return;
    const exactMatch = suggestions.find(
      (suggestion) => suggestion.title.toLowerCase() === trimmedQuery.toLowerCase()
    );
    handleSelect(exactMatch ? exactMatch.title : trimmedQuery);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    resolveSubmission();
  };

  const getOptionId = (index: number) => `${listboxId}-option-${index}`;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!listVisible || showBusyState) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % optionCount);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? optionCount - 1 : prev - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(optionCount - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      resolveSubmission();
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      setHighlightedIndex(-1);
    }
  };

  return (
    <div className="seed-search relative">
      <form onSubmit={handleSubmit} className="seed-search-form">
        <div className="seed-search-field">
          <svg className="seed-search-icon" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>

          <input
            ref={inputRef}
            id={`${listboxId}-input`}
            type="text"
            role="combobox"
            aria-label="Search Wikipedia articles"
            aria-expanded={listVisible}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={highlightedIndex >= 0 ? getOptionId(highlightedIndex) : undefined}
            value={query}
            onChange={(e) => {
              selectionCommittedRef.current = false;
              setQuery(e.target.value);
              setShowSuggestions(true);
              setHighlightedIndex(-1);
            }}
            onFocus={() => setShowSuggestions(true)}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (nextTarget instanceof HTMLElement && event.currentTarget.parentElement?.contains(nextTarget)) return;
              setShowSuggestions(false);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search Wikipedia"
            className="seed-search-input"
            disabled={isLoading}
          />

          {query && !isLoading && (
            <button
              type="button"
              aria-label="Clear search"
              className={`seed-search-clear ${isSearching ? 'is-searching' : ''}`}
              onClick={() => {
                setQuery('');
                setSuggestions([]);
                setShowSuggestions(false);
                inputRef.current?.focus();
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </button>
          )}

          {isSearching && (
            <span aria-hidden="true" className="spinner seed-search-spinner" />
          )}
          <span className="sr-only" role="status" aria-live="polite">{isSearching ? 'Searching Wikipedia' : ''}</span>

          {listVisible && (
            <ul id={listboxId} role="listbox" className="seed-search-list">
              {showBusyState ? (
                <li role="presentation" className="seed-search-empty">
                  <span role="status">Search is busy. Please try again shortly.</span>
                </li>
              ) : showEmptyState ? (
                <li>
                  <button
                    type="button"
                    id={getOptionId(0)}
                    role="option"
                    aria-selected={highlightedIndex === 0}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(trimmedQuery)}
                    className="seed-search-option"
                  >
                    <span className="truncate">No article found. Search &quot;{trimmedQuery}&quot; anyway</span>
                  </button>
                </li>
              ) : (
                suggestions.map((suggestion, index) => {
                  const isExact = suggestion.title.toLowerCase() === trimmedQuery.toLowerCase();
                  return (
                    <li key={suggestion.title}>
                      <button
                        type="button"
                        id={getOptionId(index)}
                        role="option"
                        aria-selected={index === highlightedIndex}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSelect(suggestion.title)}
                        className="seed-search-option"
                      >
                        <svg aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <span className="min-w-0 flex-1 truncate">{suggestion.title}</span>
                        {isExact && (
                          <span className="eyebrow flex-shrink-0">
                            Exact match
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          )}
        </div>

        <button
          type="submit"
          disabled={isLoading || !query.trim()}
          aria-label="Explore article"
          className="btn btn-primary seed-search-submit"
        >
          {isLoading ? (
            <>
              <span className="spinner" aria-hidden="true" />
              <span>Mapping…</span>
            </>
          ) : (
            <>
              <svg className="h-4 w-4 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span className="label-long">Map topic</span>
              <span className="label-short">Map</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}

