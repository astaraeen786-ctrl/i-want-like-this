import ChatApi "mo:caffeineai-inference-client/Apis/ChatApi";
import ChatCompletionRequest "mo:caffeineai-inference-client/Models/ChatCompletionRequest";
import ChatCompletionRequestMessage "mo:caffeineai-inference-client/Models/ChatCompletionRequestMessage";
import ChatCompletionRequestMessageOneOf "mo:caffeineai-inference-client/Models/ChatCompletionRequestMessageOneOf";
import ChatCompletionRequestMessageOneOf2 "mo:caffeineai-inference-client/Models/ChatCompletionRequestMessageOneOf2";
import ChatCompletionRequestMessageOneOf3 "mo:caffeineai-inference-client/Models/ChatCompletionRequestMessageOneOf3";
import { fromEnv } "mo:caffeineai-inference-client/Config";
import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/common";
import ConversationsLib "conversations";

module {
  /// System prompt for the personal business assistant. ONE literal string:
  /// a module-level `let` built with `#` concatenation is non-static (M0014).
  let SYSTEM_PROMPT : Text =
    "You are a friendly personal business assistant for small business owners who have little formal education. Answer in simple, short, plain sentences. Do not use jargon. Give practical next steps the owner can do today. Reply in the same language the user wrote in: English, Nepali, Hindi or Maithili. Keep answers brief and easy to read.";

  /// How many recent messages to include as context.
  let historyWindow : Nat = 10;

  /// Build the chat request messages: system prompt, then the last
  /// `historyWindow` messages of the conversation (oldest first), then the
  /// new user turn.
  func buildMessages(
    messages : Map.Map<Types.Id, Types.Message>,
    conversationId : Types.Id,
    userContent : Text,
  ) : [ChatCompletionRequestMessage.ChatCompletionRequestMessage] {
    let history = messages.values().filter(func(m) = m.conversationId == conversationId).toArray();
    let sorted = history.sort(func(a, b) {
      if (a.id < b.id) { #less } else if (a.id > b.id) { #greater } else { #equal };
    });
    let total = sorted.size();
    let start : Nat = if (total > historyWindow) { total - historyWindow } else { 0 };
    let recent = sorted.sliceToArray(start.toInt(), total.toInt());

    let systemMessage = ChatCompletionRequestMessageOneOf.JSON.init({
      content = #string(SYSTEM_PROMPT);
      role = #system_;
    });

    let historyMessages = recent.map(func(m) {
      switch (m.role) {
        case (#user) {
          #user(ChatCompletionRequestMessageOneOf2.JSON.init({
            content = #string(m.content);
            role = #user;
          }));
        };
        case (#assistant) {
          #assistant({ ChatCompletionRequestMessageOneOf3.JSON.init({ role = #assistant }) with content = ?#string(m.content) });
        };
      };
    });

    let userMessage = ChatCompletionRequestMessageOneOf2.JSON.init({
      content = #string(userContent);
      role = #user;
    });

    let all = historyMessages.concat([#user(userMessage)]);
    [#system_(systemMessage)].concat(all);
  };

  /// Send one assistant turn: append the user message, call the platform
  /// inference extension on the backend path, then append and return the
  /// assistant reply. On inference failure the user message stays stored and
  /// `#replyFailed` is returned (no partial assistant message is stored).
  public func sendAssistantMessage<system>(
    conversations : Map.Map<Types.Id, Types.Conversation>,
    messages : Map.Map<Types.Id, Types.Message>,
    counters : ConversationsLib.Counters,
    caller : Principal,
    conversationId : Types.Id,
    content : Text,
  ) : async* Result.Result<Types.AssistantTurn, Types.AssistantError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };

    let trimmed = content.trim(#predicate(func(c) = c == ' ' or c == '\n' or c == '\r' or c == '\t'));
    if (trimmed == "") { return #err(#emptyMessage) };

    switch (conversations.get(conversationId)) {
      case (null) { return #err(#notFound) };
      case (?conversation) {
        if (not Principal.equal(conversation.owner, caller)) { return #err(#notOwner) };
      };
    };

    let userMessage = switch (ConversationsLib.appendMessage(conversations, messages, counters, caller, conversationId, #user, trimmed)) {
      case (?m) { m };
      case null { return #err(#notFound) };
    };

    let config = fromEnv<system>();
    let req = ChatCompletionRequest.JSON.init({
      messages = buildMessages(messages, conversationId, trimmed);
      model = "router";
    });

    let reply : ?Text = try {
      let resp = await* ChatApi.createChatCompletion(config, req);
      if (resp.choices.size() == 0) {
        null;
      } else {
        resp.choices[0].message.content;
      };
    } catch (_) {
      null;
    };

    switch (reply) {
      case (null) { #err(#replyFailed) };
      case (?text) {
        let replyText = text.trim(#predicate(func(c) = c == ' ' or c == '\n' or c == '\r' or c == '\t'));
        if (replyText == "") { return #err(#replyFailed) };
        switch (ConversationsLib.appendMessage(conversations, messages, counters, caller, conversationId, #assistant, replyText)) {
          case (null) { #err(#notFound) };
          case (?assistantMessage) {
            #ok({ userMessage; assistantMessage });
          };
        };
      };
    };
  };
};
