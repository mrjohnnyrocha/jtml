#pragma once
#include "jtml/runtime_plan.h"
#include <filesystem>
namespace jtml::cli {
int buildPrivateP2(const jtml::RuntimeProjectPlan&, const std::vector<std::unique_ptr<ASTNode>>&,
                   const std::filesystem::path&);
}
