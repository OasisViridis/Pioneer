import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react';
import type {
  DockColumn,
  DockPanelId,
  PanelId,
  Session,
} from '../../shared/contracts/session-workspace';
import { fitDockPanels, visibleDockPanels } from '../../shared/docking';
import {
  INSPECTOR_MENU_WIDTH_PX,
  shouldAlignInspectorMenuEnd,
} from '../state/inspector-menu';
import { shouldCloseOverlayOnEscape } from '../state/keyboard-guards';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { PanelMenu } from './PanelMenu';
import { Modal } from './Modal';
import { ResizeHandle } from './ResizeHandle';
import { V22Icon, type V22IconName } from './V22Primitives';
import { panelNames } from './WorkbenchPanels';

const names: Record<DockPanelId, string> = {
  conversation: '会话',
  ...panelNames,
};
const dragType = 'application/x-pioneer-dock-panel';

const INSPECTOR_SURFACE_ORDER: readonly PanelId[] = [
  'diff',
  'outputs',
  'context',
  'runlog',
  'capabilities',
];

const INSPECTOR_SURFACE_META: Record<
  PanelId,
  { label: string; icon: V22IconName }
> = {
  diff: { label: '改动 Diff', icon: 'diff' },
  outputs: { label: '预览', icon: 'eye' },
  context: { label: '上下文', icon: 'layers' },
  runlog: { label: '运行日志', icon: 'logs' },
  capabilities: { label: '能力与授权', icon: 'bolt' },
};

export function DockSurface({
  session,
  dispatch,
  renderPanel,
  inspectorCollapsed = false,
  inspectorMaximized = false,
  activeInspectorPanel = null,
  onSelectInspectorPanel,
  onToggleInspectorMaximize,
  onCollapseInspector,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
  renderPanel: (panel: DockPanelId) => ReactNode;
  inspectorCollapsed?: boolean;
  inspectorMaximized?: boolean;
  activeInspectorPanel?: PanelId | null;
  onSelectInspectorPanel?: (panel: PanelId) => void;
  onToggleInspectorMaximize?: () => void;
  onCollapseInspector?: () => void;
}): React.JSX.Element {
  const dock = session.dock;
  const root = useRef<HTMLDivElement>(null);
  const inspectorBarRef = useRef<HTMLElement>(null);
  const launcherRef = useRef<HTMLDivElement>(null);
  const launcherButtonRef = useRef<HTMLButtonElement>(null);
  const launcherMenuRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 1200, height: 600 });
  const [dragging, setDragging] = useState<DockPanelId | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [ratioPreview, setRatioPreview] = useState<number | null>(null);
  const [weightPreview, setWeightPreview] = useState<
    Partial<Record<DockPanelId, number>>
  >({});
  const [expanded, setExpanded] = useState<DockPanelId | null>(null);
  const [focusRequest, setFocusRequest] = useState<DockPanelId | null>(null);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [launcherAlignEnd, setLauncherAlignEnd] = useState(false);

  const updateLauncherAlignment = useCallback((): void => {
    const launcher = launcherRef.current;
    if (!launcher) return;
    const launcherRect = launcher.getBoundingClientRect();
    const barRect = inspectorBarRef.current?.getBoundingClientRect();
    const clipContainer =
      launcher.closest('.session-host') ?? launcher.closest('.app-content');
    const clipRect = clipContainer?.getBoundingClientRect();
    const measuredMenuWidth =
      launcherMenuRef.current?.getBoundingClientRect().width ?? 0;
    const menuWidth =
      measuredMenuWidth > 0 ? measuredMenuWidth : INSPECTOR_MENU_WIDTH_PX;
    setLauncherAlignEnd(
      shouldAlignInspectorMenuEnd({
        launcherLeft: launcherRect.left,
        launcherRight: launcherRect.right,
        barLeft: barRect ? barRect.left : 0,
        barRight: barRect ? barRect.right : window.innerWidth,
        clipLeft: clipRect ? Math.max(0, clipRect.left) : 0,
        clipRight: clipRect
          ? Math.min(window.innerWidth, clipRect.right)
          : window.innerWidth,
        menuWidth,
      }),
    );
  }, []);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setBounds({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const all = visibleDockPanels(dock);
  // With the V22 284px left sidebar, a 1024px desktop window leaves ~720px for
  // the workbench; keep two columns available down to 560px while 640px windows
  // (~408px workbench) still collapse cleanly into the overflow menu.
  const compact = bounds.width < 560;
  const primaryColumn: DockColumn = all.includes('conversation')
    ? dock.columns[0].includes('conversation')
      ? 0
      : 1
    : visibleDockPanels(dock, 0).length
      ? 0
      : 1;
  const inspectorColumn: DockColumn = primaryColumn === 0 ? 1 : 0;
  const effectiveCollapsed =
    inspectorCollapsed && !compact && all.includes('conversation');

  const columns: [DockPanelId[], DockPanelId[]] = effectiveCollapsed
    ? primaryColumn === 0
      ? [['conversation'], []]
      : [[], ['conversation']]
    : (([0, 1] as const).map((column) =>
        compact && column !== primaryColumn
          ? []
          : fitDockPanels(
              visibleDockPanels(dock, column),
              bounds.height -
                (column === inspectorColumn && !compact ? 76 : 36),
            ),
      ) as [DockPanelId[], DockPanelId[]]);

  const temporarilyHidden = effectiveCollapsed
    ? []
    : all.filter((panel) => !columns.flat().includes(panel));

  const inspectorColumnPanels = columns[inspectorColumn].filter(
    (panel): panel is PanelId => panel !== 'conversation',
  );
  const hasInspectorChrome =
    !compact && !effectiveCollapsed && inspectorColumnPanels.length > 0;
  const [prevHasInspectorChrome, setPrevHasInspectorChrome] =
    useState(hasInspectorChrome);
  if (prevHasInspectorChrome !== hasInspectorChrome) {
    setPrevHasInspectorChrome(hasInspectorChrome);
    if (!hasInspectorChrome && launcherOpen) {
      setLauncherOpen(false);
    }
  }

  useEffect(() => {
    if (!launcherOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !launcherRef.current?.contains(event.target)
      ) {
        setLauncherOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shouldCloseOverlayOnEscape(event)) {
        event.preventDefault();
        event.stopPropagation();
        setLauncherOpen(false);
        launcherButtonRef.current?.focus();
      }
    };
    const onResize = (): void => {
      updateLauncherAlignment();
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    const resizeObserver = new ResizeObserver(() => {
      updateLauncherAlignment();
    });
    if (inspectorBarRef.current) {
      resizeObserver.observe(inspectorBarRef.current);
    }
    if (launcherRef.current) {
      resizeObserver.observe(launcherRef.current);
    }
    if (root.current) {
      resizeObserver.observe(root.current);
    }
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      resizeObserver.disconnect();
    };
  }, [launcherOpen, updateLauncherAlignment]);
  const openOptionalPanels = all.filter(
    (panel): panel is PanelId => panel !== 'conversation',
  );
  const currentActivePanel: PanelId | null =
    activeInspectorPanel && openOptionalPanels.includes(activeInspectorPanel)
      ? activeInspectorPanel
      : (inspectorColumnPanels[0] ?? openOptionalPanels[0] ?? null);

  const effectiveMaximized =
    inspectorMaximized &&
    !compact &&
    !effectiveCollapsed &&
    inspectorColumnPanels.length > 0;

  const twoColumns =
    !effectiveMaximized &&
    ((columns[0].length > 0 && columns[1].length > 0) ||
      (!compact && !effectiveCollapsed && dragging !== null));
  const minRatio = Math.max(25, (260 / Math.max(560, bounds.width - 12)) * 100);
  const maxRatio = Math.min(75, 100 - minRatio);
  const ratio = Math.min(
    maxRatio,
    Math.max(minRatio, ratioPreview ?? dock.ratio),
  );
  const weights = { ...dock.weights, ...weightPreview };
  useEffect(() => {
    if (focusRequest)
      root.current
        ?.querySelector<HTMLElement>(`[data-dock-handle="${focusRequest}"]`)
        ?.focus();
  }, [focusRequest, dock]);
  const move = (
    panel: DockPanelId,
    column: DockColumn,
    before?: DockPanelId,
  ): void => {
    dispatch({ type: 'DOCK_PANEL', id: session.id, panel, column, before });
    setFocusRequest(panel);
    setDragging(null);
    setDropTarget(null);
  };
  const drop = (
    event: React.DragEvent,
    column: DockColumn,
    before?: DockPanelId,
  ): void => {
    if (!dragging || event.dataTransfer.getData(dragType) !== dragging) return;
    event.preventDefault();
    event.stopPropagation();
    move(dragging, column, before);
  };

  const focusDockedPanel = (panel: PanelId): void => {
    onSelectInspectorPanel?.(panel);
    requestAnimationFrame(() => {
      root.current
        ?.querySelector<HTMLElement>(`.dock-panel[data-panel-id="${panel}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };

  return (
    <div
      className="workbench__body dock-surface"
      role="region"
      id="workbench-body"
      aria-label="会话面板工作区"
      ref={root}
    >
      {temporarilyHidden.length ? (
        <div className="dock-overflow">
          <span>空间不足，已临时折叠 {temporarilyHidden.length} 个面板。</span>
          <PanelMenu label="临时收起的面板" summary="展开面板">
            {temporarilyHidden.map((panel) => (
              <button
                type="button"
                key={panel}
                onClick={() => {
                  setExpanded(panel);
                }}
              >
                {names[panel]}
              </button>
            ))}
          </PanelMenu>
        </div>
      ) : null}
      <div
        className="dock-columns"
        style={{
          gridTemplateColumns: twoColumns
            ? `minmax(0, ${String(ratio)}fr) 12px minmax(0, ${String(100 - ratio)}fr)`
            : 'minmax(0, 1fr)',
        }}
      >
        {([0, 1] as const).map((column) => {
          if (effectiveMaximized && column !== inspectorColumn) return null;
          const panels = columns[column];
          if (!panels.length && !twoColumns) return null;
          const showInspectorChrome =
            column === inspectorColumn &&
            !compact &&
            !effectiveCollapsed &&
            inspectorColumnPanels.length > 0;
          const columnGrid = (
            <div
              className={`dock-column ${dropTarget === `column-${String(column)}` ? 'dock-column--target' : ''}`}
              data-dock-column={column}
              style={{
                gridTemplateRows:
                  panels
                    .map(
                      (panel) =>
                        `minmax(${String(panel === 'conversation' ? 320 : 170)}px, ${String(weights[panel])}fr)`,
                    )
                    .join(' 8px ') || 'minmax(0, 1fr)',
              }}
              onDragOver={(event) => {
                if (dragging) {
                  event.preventDefault();
                  setDropTarget(`column-${String(column)}`);
                }
              }}
              onDrop={(event) => {
                drop(event, column);
              }}
            >
              {!panels.length ? (
                <div className="dock-empty-target">
                  停靠到{column === 0 ? '左' : '右'}侧
                </div>
              ) : null}
              {panels.map((panel, index) => {
                const previous = panels[index - 1];
                const visibleInColumn = visibleDockPanels(dock, column);
                const position = visibleInColumn.indexOf(panel);
                const pairSum = previous
                  ? weights[previous] + weights[panel]
                  : 1;
                return (
                  <Fragment key={panel}>
                    {previous ? (
                      <ResizeHandle
                        label={`${names[previous]}与${names[panel]}的高度`}
                        orientation="horizontal"
                        value={(weights[previous] / pairSum) * 100}
                        min={Math.max(
                          5,
                          (0.2 / pairSum) * 100,
                          (1 - 8 / pairSum) * 100,
                        )}
                        max={Math.min(
                          95,
                          (8 / pairSum) * 100,
                          (1 - 0.2 / pairSum) * 100,
                        )}
                        extent={(bounds.height / panels.length) * 2}
                        onPreview={(value) => {
                          setWeightPreview(
                            value === null
                              ? {}
                              : {
                                  [previous]: (pairSum * value) / 100,
                                  [panel]: (pairSum * (100 - value)) / 100,
                                },
                          );
                        }}
                        onCommit={(value) => {
                          dispatch({
                            type: 'SET_DOCK_WEIGHTS',
                            id: session.id,
                            weights: {
                              [previous]: (pairSum * value) / 100,
                              [panel]: (pairSum * (100 - value)) / 100,
                            },
                          });
                        }}
                      />
                    ) : null}
                    <section
                      className={`dock-panel dock-panel--${panel} ${dropTarget === panel ? 'dock-panel--target' : ''}`}
                      aria-label={names[panel]}
                      data-panel-id={panel}
                      onDragOver={(event) => {
                        if (dragging) {
                          event.preventDefault();
                          event.stopPropagation();
                          setDropTarget(panel);
                        }
                      }}
                      onDrop={(event) => {
                        const before =
                          event.clientY <
                          event.currentTarget.getBoundingClientRect().top +
                            event.currentTarget.clientHeight / 2
                            ? panel
                            : visibleInColumn[position + 1];
                        drop(event, column, before);
                      }}
                    >
                      <header className="module-header">
                        <button
                          type="button"
                          className="panel-drag-handle"
                          data-dock-handle={panel}
                          draggable={!compact}
                          aria-label={`拖动${names[panel]}面板`}
                          title="拖动调整位置"
                          onDragStart={(event) => {
                            event.dataTransfer.setData(dragType, panel);
                            event.dataTransfer.effectAllowed = 'move';
                            setDragging(panel);
                          }}
                          onDragEnd={() => {
                            setDragging(null);
                            setDropTarget(null);
                          }}
                        >
                          <span aria-hidden="true">⠿</span> {names[panel]}
                        </button>
                        <PanelMenu label={`${names[panel]}面板菜单`}>
                          <button
                            type="button"
                            disabled={column === 0}
                            onClick={() => {
                              move(panel, 0);
                            }}
                          >
                            移至左侧
                          </button>
                          <button
                            type="button"
                            disabled={column === 1}
                            onClick={() => {
                              move(panel, 1);
                            }}
                          >
                            移至右侧
                          </button>
                          <button
                            type="button"
                            disabled={position === 0}
                            onClick={() => {
                              dispatch({
                                type: 'MOVE_PANEL',
                                id: session.id,
                                panel,
                                direction: 'earlier',
                              });
                              setFocusRequest(panel);
                            }}
                          >
                            向前移动
                          </button>
                          <button
                            type="button"
                            disabled={position === visibleInColumn.length - 1}
                            onClick={() => {
                              dispatch({
                                type: 'MOVE_PANEL',
                                id: session.id,
                                panel,
                                direction: 'later',
                              });
                              setFocusRequest(panel);
                            }}
                          >
                            向后移动
                          </button>
                          <button
                            type="button"
                            disabled={all.length === 1}
                            onClick={() => {
                              dispatch({
                                type: 'TOGGLE_PANEL',
                                id: session.id,
                                panel,
                              });
                              setFocusRequest(
                                all.find((item) => item !== panel) ?? null,
                              );
                            }}
                          >
                            收起面板
                          </button>
                        </PanelMenu>
                      </header>
                      {renderPanel(panel)}
                    </section>
                  </Fragment>
                );
              })}
            </div>
          );

          return (
            <Fragment key={column}>
              {column === 1 && twoColumns ? (
                <ResizeHandle
                  label="左右分栏宽度"
                  orientation="vertical"
                  min={minRatio}
                  max={maxRatio}
                  value={ratio}
                  extent={bounds.width - 12}
                  onPreview={setRatioPreview}
                  onCommit={(value) => {
                    dispatch({
                      type: 'SET_DOCK_RATIO',
                      id: session.id,
                      ratio: value,
                    });
                  }}
                />
              ) : null}
              {showInspectorChrome ? (
                <div className="v22-inspector-col">
                  <header ref={inspectorBarRef} className="v22-inspector-bar">
                    <div className="v22-inspector-tabs-wrap">
                      <div
                        role="tablist"
                        aria-label="检查器面板"
                        className="v22-inspector-tabs"
                      >
                        {inspectorColumnPanels.map((panel) => {
                          const selected = panel === currentActivePanel;
                          const meta = INSPECTOR_SURFACE_META[panel];
                          return (
                            <div
                              key={panel}
                              className={
                                'v22-inspector-tab' +
                                (selected ? ' v22-inspector-tab--active' : '')
                              }
                            >
                              <button
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                className="v22-inspector-tab__btn"
                                onClick={() => {
                                  focusDockedPanel(panel);
                                }}
                              >
                                <V22Icon name={meta.icon} size={12} />
                                <span>{meta.label}</span>
                              </button>
                              <button
                                type="button"
                                className="v22-inspector-tab__close"
                                aria-label={`关闭 ${meta.label}`}
                                disabled={all.length === 1}
                                onClick={() => {
                                  dispatch({
                                    type: 'TOGGLE_PANEL',
                                    id: session.id,
                                    panel,
                                  });
                                }}
                              >
                                <V22Icon name="x" size={9} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                      <div ref={launcherRef} className="v22-inspector-add">
                        <button
                          ref={launcherButtonRef}
                          type="button"
                          className={
                            'v22-icon-btn v22-icon-btn--sm' +
                            (launcherOpen ? ' v22-icon-btn--active' : '')
                          }
                          aria-label="添加检查器面板"
                          title="打开面板"
                          aria-haspopup="menu"
                          aria-expanded={launcherOpen}
                          onClick={() => {
                            if (!launcherOpen) {
                              updateLauncherAlignment();
                            }
                            setLauncherOpen((open) => !open);
                          }}
                        >
                          <V22Icon name="plus" size={13} />
                        </button>
                        {launcherOpen ? (
                          <div
                            ref={launcherMenuRef}
                            role="menu"
                            aria-label="检查器面板列表"
                            className={
                              'v22-inspector-menu' +
                              (launcherAlignEnd
                                ? ' v22-inspector-menu--end'
                                : '')
                            }
                          >
                            {INSPECTOR_SURFACE_ORDER.map((panel) => {
                              const open = !dock.hidden.includes(panel);
                              const meta = INSPECTOR_SURFACE_META[panel];
                              return (
                                <button
                                  key={panel}
                                  type="button"
                                  role="menuitemcheckbox"
                                  aria-checked={open}
                                  className="v22-inspector-menu__item"
                                  onClick={() => {
                                    if (open) {
                                      focusDockedPanel(panel);
                                    } else {
                                      dispatch({
                                        type: 'SHOW_PANEL',
                                        id: session.id,
                                        panel,
                                      });
                                      focusDockedPanel(panel);
                                    }
                                    setLauncherOpen(false);
                                  }}
                                >
                                  <V22Icon name={meta.icon} size={13} />
                                  <span>{meta.label}</span>
                                  {open ? (
                                    <V22Icon
                                      name="check"
                                      size={12}
                                      className="v22-inspector-menu__check"
                                    />
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="v22-inspector-bar__actions">
                      {onToggleInspectorMaximize ? (
                        <button
                          type="button"
                          className="v22-icon-btn v22-icon-btn--sm"
                          aria-label={
                            effectiveMaximized ? '还原检查器' : '最大化检查器'
                          }
                          title={
                            effectiveMaximized ? '还原检查器' : '最大化检查器'
                          }
                          onClick={onToggleInspectorMaximize}
                        >
                          <V22Icon
                            name={effectiveMaximized ? 'minimize' : 'maximize'}
                            size={13}
                          />
                        </button>
                      ) : null}
                      {onCollapseInspector ? (
                        <button
                          type="button"
                          className="v22-icon-btn v22-icon-btn--sm"
                          aria-label="收起检查器"
                          title="收起检查器 (Ctrl+I)"
                          onClick={onCollapseInspector}
                        >
                          <V22Icon name="x" size={13} />
                        </button>
                      ) : null}
                    </div>
                  </header>
                  {columnGrid}
                </div>
              ) : (
                columnGrid
              )}
            </Fragment>
          );
        })}
      </div>
      {expanded ? (
        <Modal
          title={`${names[expanded]} · 临时展开`}
          onClose={() => {
            setExpanded(null);
          }}
        >
          <div className="dock-expanded-content">{renderPanel(expanded)}</div>
        </Modal>
      ) : null}
    </div>
  );
}
