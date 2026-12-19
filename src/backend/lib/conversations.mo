import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Time "mo:core/Time";
import Types "../types/common";

module {
  /// Mutable counters shared with the actor (passed by reference).
  public type Counters = {
    var nextConversationId : Nat;
    var nextMessageId : Nat;
  };

  /// Longest title kept from the first user message.
  let maxTitleLength : Nat = 60;

  /// Derive a conversation title from the first user message.
  func deriveTitle(firstMessage : Text) : Text {
    let trimmed = firstMessage.trim(#predicate(func(c) = c == ' ' or c == '\n' or c == '\r' or c == '\t'));
    if (trimmed == "") { return "New conversation" };
    let chars = trimmed.chars().toArray();
    if (chars.size() <= maxTitleLength) { return trimmed };
    let slice = chars.sliceToArray(0, maxTitleLength.toInt());
    var out = "";
    for (c in slice.values()) { out := out # c.toText() };
    out # "…";
  };

  /// Create a conversation owned by `owner`. Title is derived from the first
  /// user message (truncated) or a default when empty.
  public func createConversation(
    conversations : Map.Map<Types.Id, Types.Conversation>,
    counters : Counters,
    owner : Principal,
    firstMessage : Text,
  ) : Types.Conversation {
    let id = counters.nextConversationId;
    counters.nextConversationId += 1;
    let now = Time.now();
    let conversation : Types.Conversation = {
      id;
      owner;
      title = deriveTitle(firstMessage);
      createdAt = now;
      updatedAt = now;
    };
    conversations.add(id, conversation);
    conversation;
  };

  /// Caller-owned conversations, newest first (by updatedAt desc, then id desc).
  public func listConversations(
    conversations : Map.Map<Types.Id, Types.Conversation>,
    owner : Principal,
  ) : [Types.ConversationSummary] {
    let owned = conversations.values().filter(func(c) = Principal.equal(c.owner, owner)).toArray();
    let sorted = owned.sort(func(a, b) {
      if (a.updatedAt > b.updatedAt) { #less } else if (a.updatedAt < b.updatedAt) {
        #greater;
      } else if (a.id > b.id) { #less } else if (a.id < b.id) { #greater } else { #equal };
    });
    sorted.map(func(c) = {
      id = c.id;
      title = c.title;
      createdAt = c.createdAt;
      updatedAt = c.updatedAt;
    });
  };

  /// Full conversation with messages (oldest first) when owned by `owner`,
  /// otherwise null.
  public func getConversation(
    conversations : Map.Map<Types.Id, Types.Conversation>,
    messages : Map.Map<Types.Id, Types.Message>,
    owner : Principal,
    id : Types.Id,
  ) : ?Types.ConversationWithMessages {
    switch (conversations.get(id)) {
      case (null) { null };
      case (?conversation) {
        if (not Principal.equal(conversation.owner, owner)) { return null };
        let owned = messages.values().filter(func(m) = m.conversationId == id).toArray();
        let sorted = owned.sort(func(a, b) {
          if (a.id < b.id) { #less } else if (a.id > b.id) { #greater } else { #equal };
        });
        ?{ conversation; messages = sorted };
      };
    };
  };

  /// Append a message to a caller-owned conversation and bump updatedAt.
  /// Returns null when the conversation is missing or not owned by `owner`.
  public func appendMessage(
    conversations : Map.Map<Types.Id, Types.Conversation>,
    messages : Map.Map<Types.Id, Types.Message>,
    counters : Counters,
    owner : Principal,
    conversationId : Types.Id,
    role : Types.MessageRole,
    content : Text,
  ) : ?Types.Message {
    switch (conversations.get(conversationId)) {
      case (null) { null };
      case (?conversation) {
        if (not Principal.equal(conversation.owner, owner)) { return null };
        let id = counters.nextMessageId;
        counters.nextMessageId += 1;
        let now = Time.now();
        let message : Types.Message = {
          id;
          conversationId;
          role;
          content;
          createdAt = now;
        };
        messages.add(id, message);
        conversations.add(conversationId, { conversation with updatedAt = now });
        ?message;
      };
    };
  };

  /// Delete a caller-owned conversation and its messages.
  /// Returns false when missing or not owned by `owner`.
  public func deleteConversation(
    conversations : Map.Map<Types.Id, Types.Conversation>,
    messages : Map.Map<Types.Id, Types.Message>,
    owner : Principal,
    id : Types.Id,
  ) : Bool {
    switch (conversations.get(id)) {
      case (null) { false };
      case (?conversation) {
        if (not Principal.equal(conversation.owner, owner)) { return false };
        let ids = messages.values().filter(func(m) = m.conversationId == id).map(func(m) = m.id).toArray();
        for (messageId in ids.values()) { messages.remove(messageId) };
        conversations.remove(id);
        true;
      };
    };
  };
};
