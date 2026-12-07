// Test-only P2 backend. Uses compiler-owned AST/Runtime Plan/Expression IR;
// deliberately has no source scanner or runtime expression interpreter.
#include "browser_p2.h"
#include "src/browser_p2_runtime.h"
#include "browser_build_policy.h"
#include "jtml/expression_ir.h"
#include <algorithm>
#include <fstream>
#include <set>
#include <sstream>
#include <stdexcept>

namespace jtml::cli {
namespace {
using Json = nlohmann::json;
std::string location(const SourceSpan& span, const std::string& file) {
    if (span.original) {
        const auto& original = *span.original;
        auto [line, column] = original.source->coordinates(original.begin);
        return original.source->file + ":" + std::to_string(line) + ":" + std::to_string(column);
    }
    return file + ":" + std::to_string(std::max(1, span.startLine)) + ":" +
           std::to_string(std::max(1, span.startColumn));
}
std::string quote(const std::string& value) { return Json(value).dump(); }
[[noreturn]] void reject(const SourceSpan& span, const std::string& file, const std::string& message) {
    throw std::runtime_error(location(span, file) + ": E_PRIVATE_P2: " + message);
}
std::string expression(const ExpressionIr& ir, const std::string& site, bool frame = true) {
    using K = ExpressionIrKind;
    auto child = [&](size_t i) { return expression(*ir.children.at(i), site, frame); };
    if (ir.kind == K::Literal) return ir.literal.dump();
    if (ir.kind == K::Path && ir.segments.size() == 1)
        return "r(" + quote(ir.root) + ",e," + (frame ? "f" : "null") + ")";
    if (ir.kind == K::Unary && (ir.op == "!" || ir.op == "-")) return "(" + ir.op + child(0) + ")";
    if (ir.kind == K::Conditional) return "(" + child(0) + "?" + child(1) + ":" + child(2) + ")";
    if (ir.kind == K::Binary) {
        static const std::set<std::string> ops{"+","-","*","/","%","==","!=","<",">","<=",">=","&&","||"};
        if (!ops.count(ir.op)) throw std::runtime_error("Unsupported certified P2 operator");
        auto op = ir.op == "==" ? "===" : ir.op == "!=" ? "!==" : ir.op;
        auto value = "(" + child(0) + op + child(1) + ")";
        if (ir.op == "+" || ir.op == "-" || ir.op == "*" || ir.op == "/" || ir.op == "%")
            value = "n(" + value + "," + quote(site) + ")";
        return value;
    }
    throw std::runtime_error(site + ": E_PRIVATE_P2: expression not statically emitted");
}
std::string formula(const std::string& source, const std::string& site, bool frame = true) {
    const auto ir = parseExpressionIr(source); // Existing compiler expression service.
    if (!ir || !ir->supported) throw std::runtime_error(site + ": E_PRIVATE_P2: unsupported expression plan");
    return expression(*ir, site, frame);
}
std::string body(const std::vector<RuntimePlanStatement>& statements, const std::string& file) {
    std::string result;
    for (const auto& stmt : statements) {
        const auto site = location(stmt.sourceSpan, file);
        if (stmt.kind == "assign") result += "w(" + quote(stmt.lhs) + "," + formula(stmt.expr, site) + ",e,f);\n";
        else if (stmt.kind == "show") result += "h.show(" + formula(stmt.expr, site) + "," + quote(site) + ");\n";
        else if (stmt.kind == "if") result += "if(" + formula(stmt.condition, site) + "){\n" +
            body(stmt.thenStatements, file) + "}else{\n" + body(stmt.elseStatements, file) + "}\n";
        else reject(stmt.sourceSpan, file, "unsupported action statement");
    }
    return result;
}
struct Markup {
    std::string file;
    std::vector<std::string> controls;
    std::set<std::string> externalActions;
    size_t pages = 0;
    std::string nodes(const std::vector<std::unique_ptr<ASTNode>>& ast, int depth = 0) {
        std::string result = "[";
        bool first = true;
        bool controlsStarted = false;
        for (const auto& node : ast) {
            std::string item;
            const auto site = location(node->sourceSpan, file);
            if (node->getType() == ASTNodeType::JtmlElement) {
                const auto& el = static_cast<const JtmlElementNode&>(*node);
                if (depth == 0 && el.tagName != "main") reject(node->sourceSpan,file,"use one page for inert projections");
                if (el.tagName == "main" && (depth != 0 || ++pages != 1)) reject(node->sourceSpan,file,"exactly one page is admitted");
                if (controlsStarted && el.tagName != "button") reject(node->sourceSpan,file,"static page buttons must follow all projections");
                Json attributes = Json::object();
                std::unique_ptr<ExpressionIr> click;
                for (const auto& attr : el.attributes) {
                    auto ir = buildExpressionIr(attr.value.get());
                    if (attr.key == "onClick" && el.tagName == "button") click = std::move(ir);
                    else if ((attr.key == "class" || attr.key == "type") && ir && ir->kind == ExpressionIrKind::Literal)
                        attributes[attr.key] = ir->literal;
                    else reject(node->sourceSpan, file, "only literal class/type and named button clicks are admitted");
                }
                if (el.tagName == "button") {
                    if (depth != 1 || !click || click->kind != ExpressionIrKind::Call)
                        reject(node->sourceSpan, file, "buttons must be direct page controls with named calls");
                    if (!externalActions.count(click->callee)) reject(node->sourceSpan,file,"click must name an authored root action");
                    if (attributes.contains("type") && attributes["type"] != "button") reject(node->sourceSpan,file,"only button controls are admitted");
                    controlsStarted = true;
                    std::string label;
                    for (const auto& text : el.content) {
                        if (text->getType() != ASTNodeType::ShowStatement) reject(text->sourceSpan, file, "button label must be literal");
                        auto ir = buildExpressionIr(static_cast<const ShowStatementNode&>(*text).expr.get());
                        if (!ir || ir->kind != ExpressionIrKind::Literal || !ir->literal.is_string())
                            reject(text->sourceSpan, file, "button label must be a literal string");
                        label += ir->literal.get<std::string>();
                    }
                    std::string args = "[";
                    for (size_t i = 0; i < click->children.size(); ++i) {
                        if (i) args += ',';
                        args += expression(*click->children[i], site, false);
                    }
                    args += ']';
                    controls.push_back("{attrs:" + attributes.dump() + ",label:" + quote(label) + ",action:" + quote(click->callee) + ",args:e=>" + args + "}");
                    continue;
                }
                static const std::set<std::string> tags{"main","div","span","p","h1","h2"};
                if (!tags.count(el.tagName)) reject(node->sourceSpan, file, "unsupported inert element");
                item = "{tag:" + quote(el.tagName) + ",attrs:" + attributes.dump() + ",children:" + nodes(el.content, depth + 1) + "}";
            } else if (node->getType() == ASTNodeType::ShowStatement) {
                if (depth == 0 || controlsStarted) reject(node->sourceSpan,file,"inert text must precede controls inside the page");
                auto ir = buildExpressionIr(static_cast<const ShowStatementNode&>(*node).expr.get());
                item = "{text:e=>" + expression(*ir, site, false) + "}";
            } else if (depth == 0 && (node->getType() == ASTNodeType::DefineStatement ||
                        node->getType() == ASTNodeType::DeriveStatement || node->getType() == ASTNodeType::FunctionDeclaration ||
                        node->getType() == ASTNodeType::SubscribeStatement)) continue;
            else reject(node->sourceSpan, file, "only inert text markup and root declarations are admitted");
            if (!first) result += ',';
            first = false;
            result += item;
        }
        return result + "]";
    }
};
void write(const std::filesystem::path& path, const std::string& contents) {
    std::ofstream out(path, std::ios::binary);
    if (!out || !(out << contents)) throw std::runtime_error("Cannot write private P2 asset " + path.string());
}
} // namespace
int buildPrivateP2(const RuntimeProjectPlan& project, const std::vector<std::unique_ptr<ASTNode>>& ast,
                   const std::filesystem::path& output) {
    SourceSpan empty;
    const std::string file = project.modules.empty() ? "<entry>" : project.modules.front().path;
    if (project.modules.size() != 1 || project.modules.front().id != project.entry)
        reject(empty, file, "exactly one root module is required; imports are unsupported");
    const auto& module = project.modules.front();
    const auto& plan = module.plan;
    if (module.syntax != "friendly") reject(empty,file,"only Friendly JTML 2 is admitted");
    if (!module.importedSymbols.empty() || !module.initializationImports.empty() ||
        !plan.semantic.imports.empty() || !plan.semantic.exportRecords.empty() ||
        !plan.componentDefinitions.empty() || !plan.componentInstances.empty() ||
        !plan.fetches.empty() || !plan.routes.empty() || !plan.semantic.stores.empty() || !plan.semantic.externs.empty())
        reject(empty, file, "imports, components, async, stores, routing and host bridges are unsupported");
    if (!plan.effectIssues.empty()) reject(empty, file, plan.effectIssues.front());
    validatePrivateScalarProfile(project, ast);
    std::set<std::string> effectNames, externalActions;
    for (const auto& effect : plan.subscriptions) effectNames.insert(effect.action);
    for (const auto& action : plan.actions) if (!effectNames.count(action.name)) externalActions.insert(action.name);
    Markup markup{file, {}, externalActions};
    const auto view = markup.nodes(ast);
    if (markup.pages != 1) reject(empty,file,"exactly one page is admitted");
    std::string app = "/* Compiler-emitted private P2 functions; no runtime source parser. */\n(function(h){\nconst {read:r,write:w,finite:n}=h;\nconst p={initializers:[";
    bool first = true;
    for (const auto& name : *project.stateOrder) {
        const auto found = std::find_if(plan.state.begin(), plan.state.end(), [&](const auto& x) { return x.name == name; });
        if (found == plan.state.end()) reject(empty, file, "missing source initializer plan");
        if (found->isConst) reject(found->sourceSpan, file, "immutable declarations are outside this first slice");
        if (!first) app += ',';
        first = false;
        app += "[" + quote(name) + ",e=>" + formula(found->expr, location(found->sourceSpan,file), false) + "]";
    }
    app += "],getters:{";
    first = true;
    for (const auto& getter : plan.derived) {
        if (!first) app += ',';
        first = false;
        app += quote(getter.name) + ":e=>" + formula(getter.expr, location(getter.sourceSpan,file), false);
    }
    app += "},getterOrder:" + Json(project.derivedOrder).dump() + ",actions:{";
    first = true;
    for (const auto& action : plan.actions) {
        if (!first) app += ',';
        first = false;
        app += quote(action.name) + ":{external:" + std::string(externalActions.count(action.name) ? "true" : "false") + ",params:" + Json(action.params).dump() + ",run:(e,f)=>{\n" + body(action.body,file) + "}}";
    }
    Json effects = Json::array();
    for (const auto& effect : plan.subscriptions) effects.push_back({{"action",effect.action},{"watch",effect.dependency},
        {"site",location(effect.sourceSpan,file)}});
    app += "},effects:" + effects.dump() + ",view:" + view + ",controls:[";
    for (size_t i=0;i<markup.controls.size();++i) { if(i) app+=','; app+=markup.controls[i]; }
    app += "]};\nwindow.__jtml_p2_start(p);\n})(window.__jtml_p2_helpers);\n";
    const auto p2Runtime = jtml::detail::emitPrivateP2RuntimeAsset();
    if (p2Runtime.size() > 273000) throw std::runtime_error("Private P2 runtime exceeds 273000 bytes");
    std::filesystem::create_directories(output / "components");
    write(output / "index.html", "<!doctype html><meta charset=\"utf-8\"><title>Private P2 experiment</title>"
        "<div id=\"__jtml_p2_view\"></div><div id=\"__jtml_p2_controls\"></div>"
        "<script src=\"./jtml-runtime.js\" defer></script><script src=\"./app.js\" defer></script>\n");
    write(output / "jtml-runtime.js", p2Runtime);
    write(output / "components/index.js", "/* No components admitted by private P2. */\n");
    write(output / "app.js", app);
    return 0;
}
} // namespace jtml::cli
