import { useCallback, useEffect, useState } from 'react';

import type { ServerConnectionInfo } from '../../desktop/src/shared/contracts/desktop-bridge';
import { App } from '../../desktop/src/renderer/App';
import { authenticateWithBootstrapToken } from '../../desktop/src/renderer/client/pioneer-server-client';
import { V22Mark } from '../../desktop/src/renderer/components/V22Primitives';
import { pioneerStore } from '../../desktop/src/renderer/state/pioneer-store';

const SESSION_CONN_KEY = 'pioneer.web.connection.v1';

function loadSavedConnection(): ServerConnectionInfo | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_CONN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ServerConnectionInfo>;
    if (
      typeof parsed.httpBaseUrl === 'string' &&
      typeof parsed.wsBaseUrl === 'string' &&
      typeof parsed.accessToken === 'string' &&
      typeof parsed.environmentId === 'string'
    ) {
      return {
        httpBaseUrl: parsed.httpBaseUrl,
        wsBaseUrl: parsed.wsBaseUrl,
        accessToken: parsed.accessToken,
        environmentId: parsed.environmentId,
        managedByDesktop: false,
      };
    }
  } catch {
    // Ignore invalid storage entries.
  }
  return null;
}

function saveConnection(connection: ServerConnectionInfo): void {
  try {
    window.sessionStorage.setItem(SESSION_CONN_KEY, JSON.stringify(connection));
  } catch {
    // Non-fatal in private tabs.
  }
}

function clearSavedConnection(): void {
  try {
    window.sessionStorage.removeItem(SESSION_CONN_KEY);
  } catch {
    // Non-fatal in private tabs.
  }
}

function readTokenFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const token = params.get('token')?.trim();
  return token && token.length > 0 ? token : null;
}

export function WebConnectShell(): React.JSX.Element {
  const [connection, setConnection] = useState<ServerConnectionInfo | null>(
    () => loadSavedConnection(),
  );
  const [serverUrl, setServerUrl] = useState(() => window.location.origin);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleResetConnection = useCallback((reason?: string): void => {
    clearSavedConnection();
    pioneerStore.resetConnection();
    setConnection(null);
    setToken('');
    setError(reason ?? '令牌已过期或失效，请重新输入配对码');
  }, []);

  useEffect(() => {
    if (connection === null) return;
    return pioneerStore.client.onAuthExpired((authError) => {
      handleResetConnection(authError.message);
    });
  }, [connection, handleResetConnection]);

  useEffect(() => {
    if (connection !== null) return;
    const hashToken = readTokenFromHash();
    if (hashToken === null) return;
    window.history.replaceState(null, '', window.location.pathname);
    setBusy(true);
    setError(null);
    void authenticateWithBootstrapToken(window.location.origin, hashToken)
      .then((next) => {
        saveConnection(next);
        setConnection(next);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : '自动配对失败');
      })
      .finally(() => {
        setBusy(false);
      });
  }, [connection]);

  if (connection !== null) {
    return (
      <App connection={connection} onResetConnection={handleResetConnection} />
    );
  }

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    if (!serverUrl.trim() || !token.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await authenticateWithBootstrapToken(
        serverUrl.trim(),
        token.trim(),
      );
      saveConnection(next);
      setConnection(next);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '连接控制面失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      className="app-shell"
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '100vh',
        padding: '24px',
      }}
    >
      <section
        className="library-first-use"
        style={{
          maxWidth: '460px',
          width: '100%',
          background: 'var(--pioneer-surface)',
          border: '1px solid var(--pioneer-border)',
          borderRadius: '16px',
          padding: '28px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <V22Mark size={20} />
          <strong>Pioneer Web</strong>
        </div>
        <h1 style={{ fontSize: '22px', margin: '0 0 8px' }}>
          连接到 Pioneer 控制面
        </h1>
        <p style={{ color: 'var(--pioneer-muted)', margin: '0 0 20px' }}>
          输入桌面端「设置 → 连接与驱动」中生成的配对码或服务端启动令牌。
        </p>
        <form onSubmit={(event) => void handleSubmit(event)}>
          <label className="search-field" style={{ maxWidth: 'none' }}>
            <span>服务地址</span>
            <input
              type="url"
              value={serverUrl}
              required
              onChange={(event) => {
                setServerUrl(event.currentTarget.value);
              }}
            />
          </label>
          <label className="search-field" style={{ maxWidth: 'none' }}>
            <span>配对令牌</span>
            <input
              type="password"
              value={token}
              required
              placeholder="粘贴配对码或引导令牌"
              onChange={(event) => {
                setToken(event.currentTarget.value);
              }}
            />
          </label>
          {error ? (
            <p role="alert" className="form-error" style={{ marginBottom: 12 }}>
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            className="button button--primary"
            disabled={busy || !token.trim()}
            style={{ width: '100%' }}
          >
            {busy ? '正在连接…' : '连接工作区'}
          </button>
        </form>
      </section>
    </main>
  );
}
