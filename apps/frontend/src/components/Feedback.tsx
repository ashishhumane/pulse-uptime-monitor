import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CircleAlert, Inbox, RefreshCw, TriangleAlert } from "lucide-react";
import { Toaster, toast } from "sonner";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
export const notify = (text: string) => toast.success(text);
export const failure = (text: string) => toast.error(text);
export { Loading } from "./Loading";
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty compact">
      <Inbox />
      <b>{title}</b>
      {children}
    </div>
  );
}
export function Problem({
  title,
  retry,
}: {
  title: string;
  retry?: () => void;
}) {
  return (
    <Card className="problem" role="alert">
      <CircleAlert />
      <h2>{title}</h2>
      <Button onClick={retry ?? (() => location.reload())}>
        <RefreshCw />
        Try again
      </Button>
    </Card>
  );
}
type Ask = (action: string, message: string) => Promise<boolean>;
const Context = createContext<Ask>(async () => false);
export const useConfirm = () => useContext(Context);
export function Feedback({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const [content, set] = useState({ action: "", message: "" });
  const ask: Ask = (action, message) =>
    new Promise((resolve) => {
      if (answer.current || !dialog.current) return resolve(false);
      answer.current = resolve;
      set({ action, message });
      requestAnimationFrame(() => {
        if (dialog.current) {
          dialog.current.returnValue = "cancel";
          dialog.current.showModal();
        }
      });
    });
  return (
    <Context.Provider value={ask}>
      {children}
      <Toaster position="bottom-right" closeButton duration={4500} />
      <dialog
        ref={dialog}
        className="confirmation"
        role="alertdialog"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-description"
        onClose={(e) => {
          answer.current?.(e.currentTarget.returnValue === "yes");
          answer.current = null;
        }}
      >
        <TriangleAlert />
        <h2 id="confirm-title">{content.action}?</h2>
        <p id="confirm-description">{content.message}</p>
        <form method="dialog">
          <Button value="cancel">Cancel</Button>
          <Button value="yes" className="dangerBtn">
            {content.action}
          </Button>
        </form>
      </dialog>
    </Context.Provider>
  );
}
