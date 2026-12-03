import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowLeft, Loader2, CheckCircle2, Folder, File } from "lucide-react";
import { ModalDialog } from "./ModalDialog";
import { fmtBytes, nkfApi, type CompareItem } from "../lib/api";

interface FolderCompareModalProps {
  open: boolean;
  leftDir: string;
  rightDir: string;
  onClose: () => void;
  onSynced: (msg: string) => void;
  onOpenDiff: (leftPath: string, rightPath: string) => void;
  onError: (msg: string) => void;
}

export const FolderCompareModal: React.FC<FolderCompareModalProps> = ({ open, ...props }) => {
  const [hideSame, setHideSame] = useState(true);

  return (
    <ModalDialog
      open={open}
      onClose={props.onClose}
      title="Folder Compare & Sync"
      subtitle={`${props.leftDir}  ⇄  ${props.rightDir}`}
    >
      {open && (props.leftDir && props.rightDir ? (
        <FolderComparison
          key={JSON.stringify([props.leftDir, props.rightDir])}
          {...props}
          hideSame={hideSame}
          onHideSameChange={setHideSame}
        />
      ) : (
        <p className="text-center text-sm">Choose two folders to compare.</p>
      ))}
    </ModalDialog>
  );
};

type Comparison =
  | { status: "loading" | "failed" }
  | { status: "ready"; items: CompareItem[] };

function FolderComparison({
  leftDir,
  rightDir,
  onClose,
  onSynced,
  onOpenDiff,
  onError,
  hideSame,
  onHideSameChange,
}: Omit<FolderCompareModalProps, "open"> & {
  hideSame: boolean;
  onHideSameChange: (hideSame: boolean) => void;
}) {
  const [comparison, setComparison] = useState<Comparison>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    let active = true;
    nkfApi.compareFolders(leftDir, rightDir).then(
      (items) => {
        if (active) setComparison({ status: "ready", items });
      },
      (error) => {
        if (active) {
          setComparison({ status: "failed" });
          onErrorRef.current(String(error));
        }
      },
    );
    return () => { active = false; };
  }, [leftDir, rightDir, revision]);

  if (comparison.status !== "ready") {
    return (
      <div role="status" className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
        {comparison.status === "loading" ? (
          <><Loader2 aria-hidden="true" size={16} className="motion-safe:animate-spin" /> Comparing folders...</>
        ) : "Could not compare folders."}
      </div>
    );
  }

  const { items } = comparison;
  const onlyLeft = items.filter((i) => i.status === "only_left" && i.left_path);
  const onlyRight = items.filter((i) => i.status === "only_right" && i.right_path);
  const different = items.filter((i) => i.status === "different");
  const visible = hideSame ? items.filter((i) => i.status !== "same") : items;

  const syncDirection = async (dir: "l2r" | "r2l") => {
    const sources =
      dir === "l2r"
        ? onlyLeft.map((i) => i.left_path!)
        : onlyRight.map((i) => i.right_path!);
    if (sources.length === 0) return;
    setSyncing(true);
    try {
      const dest = dir === "l2r" ? rightDir : leftDir;
      const count = await nkfApi.copyItems(sources, dest);
      onSynced(`Synced ${count} missing item(s) ${dir === "l2r" ? "Left → Right" : "Right → Left"}`);
      setComparison({ status: "loading" });
      setRevision((value) => value + 1);
    } catch (e) {
      onError(String(e));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
            Only Left: {onlyLeft.length}
          </span>
          <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
            Only Right: {onlyRight.length}
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
            Different: {different.length}
          </span>
        </div>
        <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-muted)" }}>
          <input
            type="checkbox"
            checked={hideSame}
            onChange={(e) => onHideSameChange(e.target.checked)}
          />
          Hide identical
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="py-10 text-center space-y-2">
          <CheckCircle2 size={36} className="mx-auto text-emerald-400" />
          <div className="text-sm font-semibold">Both folders match!</div>
        </div>
      ) : (
        <div
          className="rounded-xl border max-h-[45vh] overflow-y-auto nkf-scroll divide-y"
          style={{ borderColor: "var(--border)", background: "var(--bg)" }}
        >
          {visible.map((it) => (
            <div
              key={it.name}
              className="px-3 py-2 text-xs flex items-center justify-between gap-3"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {it.is_dir ? (
                  <Folder size={14} style={{ color: "var(--accent)" }} />
                ) : (
                  <File size={14} style={{ color: "var(--text-muted)" }} />
                )}
                <span className="truncate font-medium">{it.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                {it.status === "only_left" && (
                  <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
                    Left only ({it.is_dir ? "dir" : fmtBytes(it.left_size)})
                  </span>
                )}
                {it.status === "only_right" && (
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                    Right only ({it.is_dir ? "dir" : fmtBytes(it.right_size)})
                  </span>
                )}
                {it.status === "different" && (
                  <>
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                      {it.difference === "size"
                        ? `${fmtBytes(it.left_size)} ≠ ${fmtBytes(it.right_size)}`
                        : it.difference === "entry_type" ? "Types differ" : "Content differs"}
                    </span>
                    {it.difference !== "entry_type" && it.left_path && it.right_path && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDiff(it.left_path!, it.right_path!);
                        }}
                        className="px-2 py-0.5 rounded font-sans font-semibold cursor-pointer"
                        style={{ background: "var(--accent)", color: "var(--accent-text)" }}
                      >
                        Diff / Edit
                      </button>
                    )}
                  </>
                )}
                {it.status === "unreadable" && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">Could not read file</span>
                )}
                {it.status === "same" && (
                  <span style={{ color: "var(--text-muted)" }}>Identical</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={syncing || onlyRight.length === 0}
          onClick={() => syncDirection("r2l")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
          style={{ background: "var(--surface-alt)" }}
        >
          <ArrowLeft size={14} /> Sync Missing Right → Left ({onlyRight.length})
        </button>
        <button
          type="button"
          disabled={syncing || onlyLeft.length === 0}
          onClick={() => syncDirection("l2r")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
          style={{ background: "var(--accent)", color: "var(--accent-text)" }}
        >
          Sync Missing Left → Right ({onlyLeft.length}) <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}
