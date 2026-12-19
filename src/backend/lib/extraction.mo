import ChatApi "mo:caffeineai-inference-client/Apis/ChatApi";
import ChatCompletionRequest "mo:caffeineai-inference-client/Models/ChatCompletionRequest";
import ChatCompletionRequestMessageOneOf2 "mo:caffeineai-inference-client/Models/ChatCompletionRequestMessageOneOf2";
import { fromEnv } "mo:caffeineai-inference-client/Config";
import Jayson "mo:jayson/Json";
import Float "mo:core/Float";
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Types "../types/common";
import InvoicesLib "invoices";

module {
  /// The extraction prompt. Instructs the model to return ONLY JSON with the
  /// invoice shape; money values are decimal currency amounts (not cents).
  public let EXTRACTION_PROMPT : Text =
    "You are an invoice data extractor. Read the invoice text below and return ONLY a JSON object, with no prose and no code fences, matching exactly this shape:\n{\"vendor\": string, \"date\": \"YYYY-MM-DD\", \"items\": [{\"description\": string, \"quantity\": number, \"unitPrice\": number, \"amount\": number}], \"tax\": number, \"total\": number}\nRules: money values (unitPrice, amount, tax, total) are decimal currency amounts, e.g. 12.34. quantity is a whole number. date is the invoice date in YYYY-MM-DD form. If a field is missing, use an empty string, 0, or an empty array. Do not invent values.\n\nInvoice text:\n";

  /// Convert a decimal currency amount to integer cents, rounding to 2 decimals.
  func toCents(f : Float) : Int {
    Float.toInt(f * 100.0 + (if (f < 0.0) -0.5 else 0.5));
  };

  /// Read a JSON number (int or float) as a Float, defaulting to 0.
  func numberField(obj : [(Text, Jayson.Json)], key : Text) : Float {
    switch (obj.find(func((k, _)) = k == key)) {
      case (?(_, #Number(#Int(i)))) { i.toFloat() };
      case (?(_, #Number(#Float(f)))) { f };
      case (_) { 0.0 };
    };
  };

  /// Read a JSON string field, defaulting to "".
  func textField(obj : [(Text, Jayson.Json)], key : Text) : Text {
    switch (obj.find(func((k, _)) = k == key)) {
      case (?(_, #String(s))) { s };
      case (_) { "" };
    };
  };

  /// Read a JSON array field, defaulting to [].
  func arrayField(obj : [(Text, Jayson.Json)], key : Text) : [Jayson.Json] {
    switch (obj.find(func((k, _)) = k == key)) {
      case (?(_, #Array(a))) { a };
      case (_) { [] };
    };
  };

  /// Parse one line item object; missing pieces default to empty/zero.
  func parseItem(json : Jayson.Json) : ?Types.LineItem {
    switch (json) {
      case (#Object(obj)) {
        let quantityF = numberField(obj, "quantity");
        let quantity : Nat = if (quantityF <= 0.0) { 0 } else { Float.toInt(quantityF + 0.5).toNat() };
        ?{
          description = textField(obj, "description");
          quantity;
          unitPrice = toCents(numberField(obj, "unitPrice"));
          amount = toCents(numberField(obj, "amount"));
        };
      };
      case (_) { null };
    };
  };

  /// Strip surrounding prose / code fences and isolate the JSON object.
  func isolateJson(raw : Text) : Text {
    let chars = raw.chars().toArray();
    let start = switch (chars.findIndex(func(c) = c == '{')) {
      case (?i) { i };
      case null { return raw };
    };
    var end = chars.size();
    var i = chars.size();
    while (i > 0) {
      i -= 1;
      if (chars[i] == '}') { end := i + 1; break };
    };
    if (start >= end) { return raw };
    Text.fromIter(chars.sliceToArray(start.toInt(), end.toInt()).values());
  };

  /// Parse the model reply into extracted fields. Returns null when the reply
  /// cannot be parsed at all (caller then stores an empty, needs-review invoice).
  public func parseExtraction(raw : Text) : ?InvoicesLib.Extracted {
    let jsonText = isolateJson(raw);
    let ?json = Jayson.parse(jsonText) else return null;
    switch (json) {
      case (#Object(obj)) {
        let items = arrayField(obj, "items").filterMap(func(j) = parseItem(j));
        ?{
          vendor = textField(obj, "vendor");
          invoiceDate = textField(obj, "date");
          items;
          tax = toCents(numberField(obj, "tax"));
          total = toCents(numberField(obj, "total"));
        };
      };
      case (_) { null };
    };
  };

  /// Call the model through Caffeine Inference and extract invoice fields.
  /// Returns null when the call traps or the reply cannot be parsed, so the
  /// upload still succeeds with an empty, needs-review invoice.
  public func extract<system>(pdfText : Text) : async* ?InvoicesLib.Extracted {
    let config = fromEnv<system>();
    let userMessage = ChatCompletionRequestMessageOneOf2.JSON.init({
      content = #string(EXTRACTION_PROMPT # pdfText);
      role = #user;
    });
    let req = ChatCompletionRequest.JSON.init({
      messages = [#user(userMessage)];
      model = "router";
    });
    let resp = try {
      ?(await* ChatApi.createChatCompletion(config, req));
    } catch (_) {
      null;
    };
    switch (resp) {
      case (null) { null };
      case (?r) {
        if (r.choices.size() == 0) { return null };
        switch (r.choices[0].message.content) {
          case (null) { null };
          case (?text) { parseExtraction(text) };
        };
      };
    };
  };
};
