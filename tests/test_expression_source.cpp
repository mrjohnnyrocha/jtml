#include "jtml/expression_source.h"
#include "jtml/expression_ir.h"
#include "jtml/friendly.h"
#include "jtml/formatter.h"
#include "jtml/friendly_formatter.h"
#include "jtml/interpreter.h"
#include "jtml/lexer.h"
#include "jtml/parser.h"
#include "jtml/runtime_plan.h"
#include <gtest/gtest.h>

namespace {
auto parseExpression(const std::string& source) {
    Lexer lexer(source);
    Parser parser(lexer.tokenize());
    auto ast = parser.parseStandaloneExpression();
    if (!ast || !lexer.getErrors().empty() || !parser.getErrors().empty())
        throw std::runtime_error("Invalid regression expression: " + source);
    return ast;
}

// Compare semantic tree fields, excluding regenerated source text and spans.
// This does not call expressionSource or any other source serializer.
nlohmann::json meaning(const jtml::ExpressionIr& ir) {
    nlohmann::json result = { {"kind", int(ir.kind)}, {"op", ir.op},
        {"literal", ir.literal}, {"segments", ir.segments}, {"property", ir.property},
        {"callee", ir.callee}, {"method", ir.method} };
    result["children"] = nlohmann::json::array();
    for (const auto& child : ir.children) result["children"].push_back(meaning(*child));
    result["entries"] = nlohmann::json::array();
    for (const auto& entry : ir.entries)
        result["entries"].push_back({entry.key, meaning(*entry.value)});
    return result;
}

class ExpressionSourceRoundTrip : public ::testing::Test {
protected:
    JtmlTranspiler transpiler;
    Interpreter interpreter{transpiler, InterpreterConfig{0, false}};
    void SetUp() override {
        Lexer lexer(jtml::friendlyToClassic("jtml 2\nlet condition = true\nlet x = 4\n"));
        Parser parser(lexer.tokenize());
        auto program = parser.parseProgram();
        ASSERT_TRUE(parser.getErrors().empty());
        interpreter.interpret(program);
    }
    void bindings(bool condition) {
        auto env = interpreter.getCurrentEnvironment();
        env->setVariable({env->instanceID, "condition"}, std::make_shared<JTML::VarValue>(condition));
        env->setVariable({env->instanceID, "x"}, std::make_shared<JTML::VarValue>(4.0));
    }
    auto evaluate(const ExpressionStatementNode* ast) {
        return interpreter.evaluateExpression(ast, interpreter.getCurrentEnvironment());
    }
    void check(const std::string& source, bool condition, const std::string& expected) {
        SCOPED_TRACE(source + (condition ? " [true]" : " [false]"));
        bindings(condition);
        auto authored = parseExpression(source);
        auto regenerated = parseExpression(jtml::expressionSource(authored.get()));
        EXPECT_EQ(meaning(*jtml::buildExpressionIr(authored.get())),
                  meaning(*jtml::buildExpressionIr(regenerated.get())));
        // Both independently execute against a hand-written oracle.
        EXPECT_EQ(evaluate(authored.get())->toString(), expected);
        EXPECT_EQ(evaluate(regenerated.get())->toString(), expected);
    }
};

TEST_F(ExpressionSourceRoundTrip, ConditionalOperandsAndConditionsPreserveMeaning) {
    struct Case { const char* source; const char* yes; const char* no; };
    for (const auto& c : {
        Case{"(condition ? 1 : 2) + x", "5", "6"},
        Case{"(condition ? 1 : 2) * x", "4", "8"},
        Case{"(condition ? 1 : 2) / x", "0.25", "0.5"},
        Case{"!(condition ? true : false)", "false", "true"},
        Case{"(condition ? false : true) || condition", "true", "true"},
        Case{"(condition ? false : true) ? 7 : 9", "9", "7"},
        Case{"(condition ? 1 : 2) + (condition ? 3 : 4)", "4", "6"},
        Case{"condition ? (condition ? 5 : 6) : (condition ? 7 : 8)", "5", "8"},
        Case{"((condition ? true : false) ? false : true) ? 11 : 13", "13", "11"},
        Case{"(condition ? [3] : [7])[0]", "3", "7"},
        Case{"(condition ? {value: 3} : {value: 7}).value", "3", "7"},
        Case{"condition ? 5 : 1 / 0", "5", nullptr},
        Case{"condition ? 1 / 0 : 7", nullptr, "7"},
    }) {
        if (c.yes) check(c.source, true, c.yes);
        if (c.no) check(c.source, false, c.no);
    }
}

TEST_F(ExpressionSourceRoundTrip, EvaluatedArithmeticFaultCannotBeMasked) {
    for (bool condition : {false, true}) {
        bindings(condition);
        for (const std::string source : {"(condition ? 1 : 2) / 0",
                "condition ? 1 / 0 : 2 / 0",
                "(condition ? true : false) ? 1 / 0 : 2 / 0"}) {
            SCOPED_TRACE(source);
            auto authored = parseExpression(source);
            auto regenerated = parseExpression(jtml::expressionSource(authored.get()));
            EXPECT_EQ(meaning(*jtml::buildExpressionIr(authored.get())),
                      meaning(*jtml::buildExpressionIr(regenerated.get())));
            for (const auto* ast : {authored.get(), regenerated.get()}) {
                try { evaluate(ast); ADD_FAILURE() << "Expected division by zero"; }
                catch (const std::runtime_error& error) { EXPECT_STREQ(error.what(), "Division by zero"); }
            }
        }
    }
}

TEST_F(ExpressionSourceRoundTrip, FriendlyInterpolatedConditionalPreservesMeaning) {
    const auto classic = jtml::friendlyToClassic(
        "jtml 2\nlet label = \"value {((condition ? 1 : 2) + x)}!\"\n");
    Lexer lexer(classic);
    Parser parser(lexer.tokenize());
    auto program = parser.parseProgram();
    ASSERT_TRUE(parser.getErrors().empty());
    ASSERT_EQ(program.size(), 1u);
    const auto& authored = static_cast<const DefineStatementNode&>(*program[0]).expression;
    auto regenerated = parseExpression(jtml::expressionSource(authored.get()));
    EXPECT_EQ(meaning(*jtml::buildExpressionIr(authored.get())),
              meaning(*jtml::buildExpressionIr(regenerated.get())));
    for (bool condition : {false, true}) {
        bindings(condition);
        const auto expected = condition ? "value 5!" : "value 6!";
        EXPECT_EQ(evaluate(authored.get())->toString(), expected);
        EXPECT_EQ(evaluate(regenerated.get())->toString(), expected);
    }
}

TEST(ExpressionSourceSerializers, FormattersPreserveConditionalTree) {
    for (const std::string source : {"(condition ? 1 : 2) + x",
            "(condition ? 1 : 2) * x", "(condition ? 1 : 2) / x",
            "!(condition ? true : false)", "(condition ? false : true) || condition",
            "(condition ? false : true) ? 7 : 9",
            "(condition ? [3] : [7])[0]",
            "condition ? (condition ? 5 : 6) : (condition ? 7 : 8)"}) {
        SCOPED_TRACE(source);
        Lexer lexer("define result = " + source + "\\\\\n");
        Parser parser(lexer.tokenize());
        auto program = parser.parseProgram();
        ASSERT_TRUE(parser.getErrors().empty());
        const auto expected = meaning(*jtml::buildExpressionIr(parseExpression(source).get()));
        jtml::JtmlFormatter classic;
        JtmlFriendlyFormatter friendly;
        for (const auto& text : {classic.format(program), jtml::friendlyToClassic(friendly.format(program))}) {
            Lexer regeneratedLexer(text);
            Parser regeneratedParser(regeneratedLexer.tokenize());
            auto regenerated = regeneratedParser.parseProgram();
            ASSERT_TRUE(regeneratedParser.getErrors().empty()) << text;
            ASSERT_EQ(regenerated.size(), 1u) << text;
            const auto& definition = static_cast<const DefineStatementNode&>(*regenerated[0]);
            EXPECT_EQ(meaning(*jtml::buildExpressionIr(definition.expression.get())), expected) << text;
        }
    }
}

TEST(ExpressionSourceSerializers, RuntimePlanReparseRetainsAstIrAndEmittedCode) {
    Lexer lexer(jtml::friendlyToClassic("jtml 2\nlet condition = true\nlet x = 4\n"
        "get result = (condition ? 1 : 2) / x\nwhen step\n  x = (condition ? 1 : 2) + x\n"));
    Parser parser(lexer.tokenize());
    auto program = parser.parseProgram();
    ASSERT_TRUE(parser.getErrors().empty());
    const auto plan = jtml::buildRuntimePlan(program);
    ASSERT_EQ(plan.derived.size(), 1u);
    auto authored = jtml::buildExpressionIr(
        static_cast<const DeriveStatementNode&>(*program[2]).expression.get());
    auto regenerated = jtml::parseExpressionIr(plan.derived[0].expr);
    ASSERT_TRUE(regenerated);
    EXPECT_EQ(meaning(*authored), meaning(*regenerated));
    const auto json = jtml::expressionIrToRuntimePlanJson(*regenerated);
    EXPECT_EQ(json["kind"], "binary");
    EXPECT_EQ(json["operator"], "/");
    EXPECT_EQ(json["left"]["kind"], "conditional");
    EXPECT_EQ(jtml::expressionIrToJsExpression(*authored), jtml::expressionIrToJsExpression(*regenerated));
    ASSERT_EQ(plan.actions.size(), 1u);
    ASSERT_EQ(plan.actions[0].body.size(), 1u);
    const auto action = jtml::parseExpressionIr(plan.actions[0].body[0].expr);
    ASSERT_TRUE(action);
    EXPECT_EQ(action->kind, jtml::ExpressionIrKind::Binary);
    EXPECT_EQ(action->op, "+");
    ASSERT_EQ(action->children.size(), 2u);
    EXPECT_EQ(action->children[0]->kind, jtml::ExpressionIrKind::Conditional);
}
} // namespace
