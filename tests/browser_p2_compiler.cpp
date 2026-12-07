// Private test driver reuses the ordinary compiler services; no source parser here.
#include "cli/browser_build.h"
#include "cli/browser_build_policy.h"
#include "cli/browser_p2.h"
#include "jtml/semantic.h"
#include <iostream>
int main(int argc, char** argv) {
    if (argc != 3) return 1;
    try {
        auto ast = jtml::cli::parseProgramFromFile(argv[1],jtml::SyntaxMode::Auto);
        const auto semantic = jtml::analyzeSemanticProgram(ast,jtml::cli::readFile(argv[1]));
        auto project = jtml::cli::buildRuntimeProjectPlanForInput(argv[1],jtml::SyntaxMode::Auto,ast,semantic,false);
        jtml::lowerBrowserScalarStorage(project);
        jtml::cli::validateBrowserRuntimeBindingOwnership(project,jtml::cli::BrowserCertification::PrivateStrictScalar);
        return jtml::cli::buildPrivateP2(project,ast,argv[2]);
    } catch(const std::exception& error) {std::cerr<<error.what()<<'\n'; return 1;}
}
