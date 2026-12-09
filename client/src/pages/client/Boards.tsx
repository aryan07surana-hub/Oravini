import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import ClientLayout from "@/components/layout/ClientLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Loader2, MoreHorizontal, Pencil, Plus, Trash2, Sparkles } from "lucide-react";
import { BOARDS_CSS } from "./boardsStyles";
import { MAX_BOARD_TITLE_CHARS } from "@shared/boards";

interface BoardRow { id: string; title: string; item_count: number; preview: string[] | null; updated_at: string }

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

// Fixed slots so the mini preview looks like a tidy board, not random noise.
const SLOTS = [
  { l: 10, t: 16, w: 68, h: 46 }, { l: 86, t: 36, w: 62, h: 40 }, { l: 152, t: 14, w: 54, h: 44 },
  { l: 24, t: 80, w: 66, h: 40 }, { l: 100, t: 90, w: 60, h: 34 }, { l: 168, t: 76, w: 58, h: 42 },
];

function MiniBoard({ kinds }: { kinds: string[] }) {
  return (
    <div className="bl-prev">
      {kinds.slice(0, SLOTS.length).map((k, i) => (
        <div key={i} className={`bl-mini ${k}`} style={{ left: SLOTS[i].l, top: SLOTS[i].t, width: SLOTS[i].w, height: SLOTS[i].h }}>
          <i /><i style={{ width: "86%" }} /><i style={{ width: "58%" }} />
        </div>
      ))}
    </div>
  );
}

function EmptyArt() {
  return (
    <div className="bl-art" aria-hidden>
      <svg viewBox="0 0 340 170"><path d="M118 62 C150 62 150 100 182 100" stroke="#9aa7c4" strokeWidth="2" fill="none" /><path d="M236 70 C262 70 262 118 232 124" stroke="#9aa7c4" strokeWidth="2" fill="none" /></svg>
      <div className="c" style={{ left: 30, top: 26, width: 92, height: 56, ["--mc" as any]: "#f5b5b0" }}><i /><i style={{ width: "85%" }} /><i style={{ width: "55%" }} /></div>
      <div className="c" style={{ left: 182, top: 78, width: 92, height: 56, ["--mc" as any]: "#a9c6f7" }}><i /><i style={{ width: "80%" }} /><i style={{ width: "60%" }} /></div>
      <div className="c" style={{ left: 218, top: 20, width: 90, height: 52, ["--mc" as any]: "#f0d27a", background: "#fffbee" }}><i /><i style={{ width: "70%" }} /></div>
      <div className="c" style={{ left: 60, top: 98, width: 86, height: 48, ["--mc" as any]: "#a8dcc0" }}><i /><i style={{ width: "75%" }} /></div>
    </div>
  );
}

function BoardsInner() {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [renaming, setRenaming] = useState<BoardRow | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<BoardRow | null>(null);

  const { data, isLoading, error } = useQuery<{ boards: BoardRow[]; limits: { maxBoards: number } }>({ queryKey: ["/api/boards"] });
  const boards = data?.boards ?? [];

  const create = useMutation({
    mutationFn: () => apiRequest("POST", "/api/boards", { title: "Untitled board" }),
    onSuccess: (r: any) => { qc.invalidateQueries({ queryKey: ["/api/boards"] }); navigate(`/boards/${r.board.id}`); },
    onError: (e: any) => toast({ title: "Couldn't create the board", description: e.message, variant: "destructive" }),
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; title: string }) => apiRequest("PATCH", `/api/boards/${v.id}`, { title: v.title }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/boards"] }); setRenaming(null); },
    onError: (e: any) => toast({ title: "Couldn't rename", description: e.message, variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/boards/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/boards"] }); setDeleting(null); },
    onError: (e: any) => toast({ title: "Couldn't delete", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="bd bl">
      <style>{BOARDS_CSS}</style>
      <div className="bl-head">
        <div>
          <h1 className="bl-title">Boards</h1>
          <p className="bl-sub">Pin your winners, notes and transcripts on one canvas, then let the copilot write from the whole board in your voice.</p>
        </div>
        {boards.length > 0 && (
          <button className="bd-btn primary" onClick={() => create.mutate()} disabled={create.isPending}>
            {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} New board
          </button>
        )}
      </div>

      {isLoading && <div style={{ display: "flex", justifyContent: "center", padding: 60 }}><Loader2 className="animate-spin" size={22} color="#2e78ef" /></div>}
      {error && !isLoading && <div className="bl-empty"><h2>Boards are unavailable right now</h2><p>{(error as any).message || "Please try again in a moment."}</p></div>}

      {!isLoading && !error && boards.length === 0 && (
        <div className="bl-empty">
          <EmptyArt />
          <h2>Start your first board</h2>
          <p>A board is a free canvas. Drop in the videos, links and notes that are already working for you, connect the ideas, and ask the copilot to turn the whole thing into hooks, scripts and captions.</p>
          <button className="bd-btn primary" style={{ height: 40, padding: "0 20px", fontSize: 14 }} onClick={() => create.mutate()} disabled={create.isPending}>
            {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Create a board
          </button>
          <div className="bl-steps">
            <span><b>1.</b> Drop in what's winning</span><span><b>2.</b> Arrange and connect it</span><span><b>3.</b> Write from it with the copilot</span>
          </div>
        </div>
      )}

      {boards.length > 0 && (
        <div className="bl-grid">
          <button className="bl-new" onClick={() => create.mutate()} disabled={create.isPending}>
            <span className="plus"><Plus size={18} /></span>New board
          </button>
          {boards.map((b) => (
            <div key={b.id} style={{ position: "relative" }}>
              <div className="bl-card" role="button" tabIndex={0} onClick={() => navigate(`/boards/${b.id}`)} onKeyDown={(e) => { if (e.key === "Enter") navigate(`/boards/${b.id}`); }}>
                <MiniBoard kinds={b.preview ?? []} />
                <div className="bl-body">
                  <div className="bl-name">{b.title}</div>
                  <div className="bl-meta">{b.item_count} {b.item_count === 1 ? "card" : "cards"} · Updated {timeAgo(b.updated_at)}</div>
                </div>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="bd-icon-btn bl-menu" aria-label="Board options" onClick={(e) => e.stopPropagation()}><MoreHorizontal size={16} /></button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => { setRenaming(b); setName(b.title); }}><Pencil size={14} style={{ marginRight: 8 }} />Rename</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setDeleting(b)} style={{ color: "#c62828" }}><Trash2 size={14} style={{ marginRight: 8 }} />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename board</DialogTitle></DialogHeader>
          <Input value={name} maxLength={MAX_BOARD_TITLE_CHARS} autoFocus onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && name.trim() && renaming) rename.mutate({ id: renaming.id, title: name.trim() }); }} />
          <DialogFooter>
            <button className="bd-btn" onClick={() => setRenaming(null)}>Cancel</button>
            <button className="bd-btn primary" disabled={!name.trim() || rename.isPending} onClick={() => renaming && rename.mutate({ id: renaming.id, title: name.trim() })}>Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleting?.title}"?</AlertDialogTitle>
            <AlertDialogDescription>This removes the board, all its cards, connections and copilot chat. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)} style={{ background: "#d64545", color: "#fff" }}>Delete board</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function Boards() {
  return (
    <ClientLayout>
      <ErrorBoundary><BoardsInner /></ErrorBoundary>
    </ClientLayout>
  );
}
