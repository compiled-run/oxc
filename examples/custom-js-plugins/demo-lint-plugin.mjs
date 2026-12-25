const noTsuiIf = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Demo a JavaScript rule visiting authored TSUI control syntax",
    },
    messages: {
      avoid: "Demo rule: prefer a declarative component over this TSUI @if block.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXIfExpression(node) {
        context.report({ node, messageId: "avoid" });
      },
    };
  },
};

const requireKeyedFor = {
  meta: {
    type: "problem",
    docs: {
      description: "Require a key expression on TSUI @for blocks",
    },
    messages: {
      missing: "TSUI @for blocks should declare `key <expression>`.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXForExpression(node) {
        if (node.key == null) context.report({ node, messageId: "missing" });
      },
    };
  },
};

export default {
  meta: {
    name: "eslint-plugin-tsui-demo",
    version: "0.1.0",
  },
  rules: {
    "no-tsui-if": noTsuiIf,
    "require-keyed-for": requireKeyedFor,
  },
};
