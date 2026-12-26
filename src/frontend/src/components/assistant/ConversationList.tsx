import { cn } from "@/lib/utils";
import type { ConversationSummary, Id } from "@/types";
import { Plus, Trash2 } from "lucide-react";
import { formatRelativeTime } from "./relative-time";

interface ConversationListProps {
  conversations: ConversationSummary[];
  activeId: Id | undefined;
  isLoading: boolean;
  isCreating: boolean;
  onSelect: (id: Id) => void;
  onNewChat: () => void;
  onDelete: (id: Id) => void;
  onClearEmpty: () => void;
}

export function ConversationList({
  conversations,
  activeId,
  isLoading,
  isCreating,
  onSelect,
  onNewChat,
  onDelete,
  onClearEmpty,
}: ConversationListProps) {
  const emptyConversationCount = conversations.filter(
    (conversation) => conversation.userMessageCount === 0,
  ).length;
  const visibleConversations = conversations.filter(
    (conversation) =>
      conversation.userMessageCount > 0 || conversation.id === activeId,
  );

  return (
    <aside
      data-ocid="assistant.conversation_list"
      className="glass rounded-bubble p-3 lg:w-72 lg:shrink-0"
    >
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Chats
        </h2>
        <div className="flex items-center gap-2">
          {emptyConversationCount > 1 && (
            <button
              type="button"
              data-ocid="assistant.clear_empty_button"
              onClick={onClearEmpty}
              className="press rounded-full px-2 py-1.5 text-xs font-medium text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Clear empty
            </button>
          )}
          <button
            type="button"
            data-ocid="assistant.new_chat_button"
            onClick={onNewChat}
            disabled={isCreating}
            className="press inline-flex items-center gap-1.5 rounded-full bg-primary-gradient px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            New chat
          </button>
        </div>
      </div>

      {isLoading ? (
        <div
          data-ocid="assistant.conversation_list.loading_state"
          className="space-y-2 px-1 py-2"
        >
          {["s1", "s2", "s3"].map((id) => (
            <div
              key={id}
              className="h-12 animate-pulse rounded-2xl bg-muted/70"
            />
          ))}
        </div>
      ) : visibleConversations.length === 0 ? (
        <p
          data-ocid="assistant.conversation_list.empty_state"
          className="px-2 py-3 text-xs text-muted-foreground"
        >
          No chats yet. Start a new one.
        </p>
      ) : (
        <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {visibleConversations.map((conversation, index) => {
            const active = conversation.id === activeId;
            return (
              <li
                key={conversation.id.toString()}
                data-ocid={`assistant.conversation.item.${index + 1}`}
                className="min-w-[11rem] lg:min-w-0"
              >
                <div
                  className={cn(
                    "group flex items-center gap-1 rounded-2xl pr-1 transition-smooth",
                    active ? "bg-accent/60" : "hover:bg-muted",
                  )}
                >
                  <button
                    type="button"
                    data-ocid={`assistant.conversation.open_button.${index + 1}`}
                    onClick={() => onSelect(conversation.id)}
                    className="lift min-w-0 flex-1 rounded-2xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span className="block truncate text-sm font-medium text-foreground">
                      {conversation.title || "New chat"}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {formatRelativeTime(conversation.updatedAt)}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-ocid={`assistant.conversation.delete_button.${index + 1}`}
                    aria-label={`Delete ${conversation.title || "chat"}`}
                    onClick={() => onDelete(conversation.id)}
                    className="press inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
