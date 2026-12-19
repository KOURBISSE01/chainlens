import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { WsMessage } from "@p33/shared";
import { WS_URL } from "./api";

export type LiveState = "connecting" | "live" | "offline";

interface LiveContextValue {
  state: LiveState;
  indexedHead: number | null;
  chainAnchor: string | null;
  lastEventAt: number | null;
}

const LiveContext = createContext<LiveContextValue>({
  state: "connecting",
  indexedHead: null,
  chainAnchor: null,
  lastEventAt: null,
});

export function useLive(): LiveContextValue {
  return useContext(LiveContext);
}

export function LiveProvider({ children }: { children: ReactNode }): JSX.Element {
  const queryClient = useQueryClient();
  const [state, setState] = useState<LiveState>("connecting");
  const [indexedHead, setIndexedHead] = useState<number | null>(null);
  const [chainAnchor, setChainAnchor] = useState<string | null>(null);
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const attempt = useRef(0);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let closed = false;

    const connect = () => {
      if (closed) return;
      setState("connecting");
      socket = new WebSocket(WS_URL);

      socket.onopen = () => {
        attempt.current = 0;
        setState("live");
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        let message: WsMessage;
        try {
          message = JSON.parse(event.data) as WsMessage;
        } catch {
          return;
        }
        setLastEventAt(Date.now());
        if (message.type === "hello") {
          setIndexedHead(message.indexedHead);
          setChainAnchor(message.chainAnchor);
          return;
        }
        if (message.type === "reorg") {
          setIndexedHead(message.indexedHead);
          setChainAnchor(message.chainAnchor);
          void queryClient.invalidateQueries();
          return;
        }
        if (message.type === "newBlock") {
          setIndexedHead((prev) => (prev === null ? message.block.number : Math.max(prev, message.block.number)));
          void queryClient.invalidateQueries({ queryKey: ["blocks"] });
          void queryClient.invalidateQueries({ queryKey: ["block"] });
          void queryClient.invalidateQueries({ queryKey: ["transactions"] });
          void queryClient.invalidateQueries({ queryKey: ["status"] });
          return;
        }
        if (message.type === "newTx") {
          void queryClient.invalidateQueries({ queryKey: ["transactions"] });
          void queryClient.invalidateQueries({ queryKey: ["block"] });
          void queryClient.invalidateQueries({ queryKey: ["address"] });
          return;
        }
        if (message.type === "newEvent") {
          void queryClient.invalidateQueries({ queryKey: ["events"] });
          void queryClient.invalidateQueries({ queryKey: ["transaction"] });
        }
      };

      socket.onclose = () => {
        if (closed) return;
        setState("offline");
        const delay = Math.min(10_000, 500 * 2 ** attempt.current);
        attempt.current += 1;
        retryTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      closed = true;
      window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [queryClient]);

  const value = useMemo(
    () => ({ state, indexedHead, chainAnchor, lastEventAt }),
    [state, indexedHead, chainAnchor, lastEventAt],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
