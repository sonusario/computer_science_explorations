// The guided steps of the Ratify exploration: text, which explorer to show,
// and which exercise (from exercises.js) goes with each step.
//
// Step fields
//   id        stable key (used in the URL hash and saved progress)
//   part      'Start' | 'Interpreter' | 'Compiler' | 'Native' | 'Next'
//   title     short name for the step list
//   body      lesson text (HTML)
//   explore   { kind, ...options } for ui.js, or null
//   exercise  key into RatifyExercises.EX, or null
(function (root) {
'use strict';

const EXAMPLES = {
  basics: { title: 'Words, lists and @', src:
`hello world
(a b c)
(a b c) @
nothing @` },
  booleans: { title: 'True, false, not, equal', src:
`((x y) T (-> x)) $
((x y) F (-> y)) $
((b) NOT (F -> T) (T -> F)) $
((x y) eq (y x -> T) (-> F)) $
T NOT @
apple apple eq @
apple pear eq @` },
  lazyNot: { title: 'Functions as values', src:
`((x y) T (-> x)) $
((x y) F (-> y)) $
((b) NOT (-> F T b @)) $
T NOT @
F NOT @` },
  stackTools: { title: 'dup, swap, prepend', src:
`((d) dup (-> d d)) $
((x y) swap (-> y x)) $
((item lst) prepend (-> (item lst /@))) $
a dup @
1 2 swap @
a (b c) prepend @` },
  eater: { title: 'eater (a loop)', src:
`((eat until) eater
    (until until ->)
    (-> until eater @)) $
a b c d STOP e f g h STOP eater @` },
  typical: { title: 'Conditions and outputs', src:
`((1 2) typical (hello world -> 2 , 1 there) (-> goodbye)) $
hello world typical @
good night typical @` },
  count: { title: 'Count to 999', src:
`((d) inc (0 -> 1) (1 -> 2) (2 -> 3) (3 -> 4) (4 -> 5)
         (5 -> 6) (6 -> 7) (7 -> 8) (8 -> 9) (9 -> 0)) $
((h t o) count
    (9 9 9 -> 9 9 9)
    (h 9 9 -> h inc @ 0 0 count @)
    (h t 9 -> h t inc @ 0 count @)
    (-> h t o inc @ count @)) $
0 0 0 count @` },
  multiply: { title: 'Tally multiplication', src:
`((x) rem (->)) $
((a b) add (-> (a /@ b /@))) $
((n) dec (-> (n /@ rem /@))) $
((x y) same (y x -> T) (-> F)) $
((c t e) if (T t e -> t @) (F t e -> e @)) $
((a b acc) mul
    (-> b () same @ (acc) (a b dec @ acc a add @ mul @) if @)) $
(i i i i i i i i i i i i) (i i i i i i i i i i i i) () mul @` },
  forward: { title: '/@ inside a list', src:
`((d) dup (-> d d)) $
(a dup /@ b)
((a dup /@ b))
((a dup /@ b)) @` }
};

const STEPS = [
{ id: 'meet', part: 'Start', title: 'Meet Ratify', explore: { kind: 'repl', examples: ['basics', 'booleans', 'stackTools', 'eater', 'typical', 'count'] }, exercise: null, body: `
<p><b>Ratify</b> is a small language sonus designed around 2020, inspired by the lambda calculus, Forth and Lisp. A program is a row of words and lists that act on a stack, and a function is a list of <i>rewrite rules</i>: when its conditions match the inputs, its outputs replace them. This course uses Ratify as the target for building an interpreter and then a compiler, one small, tested piece at a time.</p>
<p>Try the examples on the right. Four rules cover most of the language:</p>
<ul class="rules">
<li>A <b>word</b> such as <code>hello</code> is pushed onto the stack.</li>
<li>A <b>list</b> <code>( … )</code> is pushed as one item.</li>
<li><code>@</code> <b>calls</b> the item before it: a list spills its contents back into the program, a defined name runs its function, and any other word stays as it is.</li>
<li><code>$</code> <b>defines</b> a function from the list before it: <code>((x y) swap (-&gt; y x)) $</code> means “take two inputs, put back the second then the first”.</li>
</ul>
<p>Everything else (<code>/@</code>, conditions before <code>-&gt;</code>, depth) is introduced when the course builds it. The <a href="reference.html">reference</a> has the whole language on one page.</p>
<div class="map">
  <div><b>Part 1 · Interpreter</b><span>source → tokens → tree → stack machine → definitions → matching → outputs</span></div>
  <div><b>Part 2 · Compiler</b><span>tree → bytecode → virtual machine · definitions → JavaScript · constant lists · measure</span></div>
  <div><b>Part 3 · Native code</b><span>no VM: WebAssembly bytes · values in memory · instructions · a runtime system</span></div>
</div>
<p class="dim">This is the 2020 version of Ratify (the <code>ratify_py</code> interpreter and write-up in The Sterling Python Archive). Later sketches of the language added more symbols; they're listed at the end.</p>` },

{ id: 'tokens', part: 'Interpreter', title: 'Tokens', explore: { kind: 'tokens' }, exercise: 'tokenize', body: `
<p>An interpreter starts by cutting the source text into <b>tokens</b>, the smallest pieces that mean something. This stage is the <i>lexer</i> (or scanner). It knows nothing about what the tokens do; it only decides where one ends and the next begins.</p>
<p>Ratify has six special tokens: <code>(</code> <code>)</code> <code>/@</code> <code>@</code> <code>$</code> <code>-&gt;</code>. They split words even with no spaces around them, so <code>a@b</code> is three tokens. Everything else between whitespace and specials is a <b>word</b>, so <code>1+1</code> is one word and quote marks are ordinary characters.</p>
<p>One rule needs care: <code>/@</code> must be tried before <code>@</code>, or <code>x/@</code> would become <code>x/</code>, <code>@</code>. Trying the longest special first is called <b>maximal munch</b>, and almost every lexer does it.</p>
<p>The original Python interpreter did this with a chain of string replacements (put spaces around each special, then split on spaces). A scanner that walks the text once does the same job and can also remember where each token came from, which is what error messages need later.</p>` },

{ id: 'read', part: 'Interpreter', title: 'Reading lists', explore: { kind: 'tree' }, exercise: 'read', body: `
<p>Next, the <b>reader</b> (a tiny <i>parser</i>) turns the flat token list into a tree. In Ratify the only structure is nesting: every <code>(</code> opens a list and the matching <code>)</code> closes it. The result is an array of items, where each item is a word (a string) or a list (an array). This tree is the program's <b>abstract syntax tree</b>, or AST.</p>
<p>Keep a stack of the lists that are still open. On <code>(</code>, start a new list inside the innermost open one. On <code>)</code>, close it. Two inputs are errors: a <code>)</code> with nothing open, and input that ends while a list is still open.</p>
<p>The explorer colours each list by its <b>depth</b>, how many lists it sits inside. Depth matters in the next step: whether <code>@</code>, <code>/@</code>, <code>$</code> and <code>-&gt;</code> do anything depends on it. The live ones are drawn solid, the inert ones faded.</p>
<p class="dim">The original read and ran the program in a single pass. Reading first, then running, gives the same results, because brackets never depend on what the program does. Splitting the stages lets each one be tested alone.</p>` },

{ id: 'machine', part: 'Interpreter', title: 'The stack machine', explore: { kind: 'trace', examples: ['basics', 'lazyNot', 'forward', 'eater', 'stackTools'] }, exercise: 'evaluate', body: `
<p>The heart of the interpreter is <code>evaluate(items, depth)</code>. It keeps a <b>stack</b> and an <b>input</b> (the items still to run), and takes items from the front of the input one at a time:</p>
<table class="tbl">
<tr><th>item</th><th>when</th><th>what happens</th></tr>
<tr><td>a list</td><td>always</td><td>evaluate its contents at <code>depth + 1</code>, push the resulting list</td></tr>
<tr><td><code>$</code></td><td>depth 0</td><td>pop a list and define it as a function</td></tr>
<tr><td><code>@</code></td><td>depth 0</td><td rowspan="2">pop a value and call it; its <b>outputs go back on the front of the input</b> (nothing happens if the stack is empty)</td></tr>
<tr><td><code>/@</code></td><td>depth 0 or 1</td></tr>
<tr><td><code>-&gt;</code></td><td>depth 0</td><td>error: arrows belong in definitions</td></tr>
<tr><td>anything else</td><td></td><td>push it (this is how specials become inert inside lists)</td></tr>
</table>
<p>The bold part is what makes Ratify a <b>rewriting</b> language. A call doesn't return values to the stack; it returns <i>program text</i> that is read next. That's why <code>-&gt; F T b @</code> works: the output itself contains an <code>@</code> that runs once it's read. Calling a list just spills its items back into the input, which makes a list a piece of code you can carry around and run later, the way a lambda is.</p>
<p><code>/@</code> is the “forward” call: it also runs one level inside a list, so <code>(a dup /@ b)</code> builds <code>(a a b)</code>. Two levels deep it waits. Step through the <i>/@ inside a list</i> example to watch the frames.</p>
<p>Call <code>env.tick()</code> once per item. The real interpreter counts steps there and stops runaway programs: an interpreter can't tell in general whether a program will ever finish (that's the halting problem), so it sets a budget instead.</p>` },

{ id: 'define', part: 'Interpreter', title: 'Definitions', explore: { kind: 'def', focus: 'structure' }, exercise: 'parseDefinition', body: `
<p>When <code>$</code> runs, it pops a list and turns it into a function. A definition list has three parts:</p>
<div class="anatomy"><code><span class="d-par">(x y)</span> <span class="d-name">eq</span> (<span class="d-cond">y x</span> -&gt; <span class="d-out">T</span>) (-&gt; <span class="d-out">F</span>)</code></div>
<ul class="rules">
<li><span class="d-par">parameters</span>: a list of plain words, one per input;</li>
<li><span class="d-name">the name</span>: a plain word;</li>
<li>one or more <b>clauses</b>, each <code>(<span class="d-cond">conditions</span> -&gt; <span class="d-out">outputs</span>)</code>. Conditions are optional, but if there are any there must be one per parameter.</li>
</ul>
<p>(The colours follow sonus's original diagram of the definition structure.)</p>
<p><code>parseDefinition</code> checks all of this and returns a plain record: <code>{ name, params, clauses: [{ matches, outputs }] }</code>. Doing the checks once, when the function is defined, means calls never have to re-check them. Turning loose syntax into a checked, convenient shape is the job every later stage relies on.</p>
<p>Only the first <code>-&gt;</code> in a clause splits it; a second one is simply an output word. Try some broken definitions in the explorer to see each error.</p>` },

{ id: 'match', part: 'Interpreter', title: 'Matching', explore: { kind: 'def', focus: 'match' }, exercise: 'selectClause', body: `
<p>A call takes as many items off the stack as the function has parameters (fewer if the stack runs short) and <b>binds</b> them to the parameter names, left to right. Then it tries each clause in order and runs the first one whose conditions hold:</p>
<ul class="rules">
<li>no conditions: the clause always matches (a catch-all);</li>
<li>otherwise each condition is compared with the input in the same position. A plain word must equal the input. But if the condition is a <b>parameter name</b>, it stands for that parameter's input.</li>
</ul>
<p>That second rule is how <code>((x y) eq (y x -&gt; T) (-&gt; F))</code> tests equality: the conditions become “input 1 equals y's value, and input 2 equals x's value”. Lists compare item by item. A missing input compares as an empty word, so it never matches.</p>
<p>If no clause matches, the call puts back nothing at all, and its inputs are gone. Try <code>NOT</code> on <code>maybe</code>.</p>
<p>This is <b>pattern matching</b>, the same idea as <code>match</code> in Rust or function clauses in Haskell, in its simplest form: patterns are only words and repeated variables.</p>` },

{ id: 'output', part: 'Interpreter', title: 'Building the output', explore: { kind: 'def', focus: 'output' }, exercise: 'instantiate', body: `
<p>The chosen clause's outputs are a <b>template</b>. Building the output means copying it with each bound parameter name replaced by its input, at any depth of nesting. A parameter that didn't get an input is simply left out.</p>
<p>The finished output goes back on the front of the input (step 3), so it's read like any other program text. Together, matching plus template filling is a <b>term rewriting</b> step: <code>apple apple eq @</code> is rewritten to <code>T</code>, and with <code>NOT</code> defined as <code>((b) NOT (-&gt; F T b @))</code>, <code>T NOT @</code> becomes <code>F T T @</code>, which rewrites again to <code>F</code>.</p>
<p>Names are replaced as plain text, wherever they occur. That's simple and fast, but it means a name has no scope: the parameter <code>b</code> in <code>-&gt; F T b @</code> wins over any function called <code>b</code>, so you can pass a function in by name and call it. The lambda calculus has the same substitution step, with careful rules (capture-avoiding substitution) that Ratify does without.</p>
<p>A note on sharing: when an input appears twice in an output, both copies are the same list. That's only safe because nothing here ever changes a list after it's built. The original Python reader emptied lists as it read them, so its second copy came out empty (see the <a href="reference.html#quirks">reference</a>). Data that never changes is one of the most useful properties an interpreter can have.</p>` },

{ id: 'yours', part: 'Interpreter', title: 'Your interpreter', explore: { kind: 'yours', examples: ['booleans', 'stackTools', 'eater', 'count', 'multiply'] }, exercise: null, body: `
<p>Those six functions are a complete interpreter:</p>
<pre class="code">tokenize → read → evaluate
                    ├─ parseDefinition   (on $)
                    └─ selectClause + instantiate   (on @ and /@)</pre>
<p>The REPL on the right runs on <b>your</b> versions of every function whose tests pass, and on the reference for the rest. It runs in a separate worker, so a loop in your code can be stopped. Like the original, a session keeps its stack and definitions between runs, and each run reads the old stack in front of the new input.</p>
<p>Try the bigger examples. <i>Count to 999</i> makes about a thousand calls; <i>tally multiplication</i> builds a 144-item list by repeated adding. Each run reports how many steps it took. Those numbers are where Part 2 starts.</p>` },

{ id: 'why', part: 'Compiler', title: 'Why compile?', explore: { kind: 'profile', examples: ['count', 'multiply', 'eater'] }, exercise: null, body: `
<p>An interpreter rediscovers the same facts every time it runs. Each time <code>count</code> is called, it rebuilds a map of bindings, walks the clause list, looks up each condition word to see whether it's a parameter, and walks the output template to see which words to replace. None of that depends on the inputs. Only the comparisons do.</p>
<p>A <b>compiler</b> does that work once, ahead of time, and produces a program in which only the input-dependent part remains. The profile on the right counts the repeated work for a few programs.</p>
<p>What can a Ratify compiler decide early?</p>
<ul class="rules">
<li><b>Depth rules.</b> Whether an <code>@</code> is live depends only on where it sits in the source. Decide it once.</li>
<li><b>Definitions.</b> Once a definition is made, its clauses are fixed. Turn each one into straight-line code.</li>
<li><b>Constants.</b> Some lists can never change when they're evaluated. Prove it once and skip the work.</li>
</ul>
<p>And what can't it decide? Outputs are program text that only exists at run time, and <code>$</code> can define or redefine a function while the program runs. So the compiler has to ship with the runtime and be called again as new code appears. Lisp's <code>eval</code> and every JavaScript engine's JIT live with the same problem.</p>` },

{ id: 'bytecode', part: 'Compiler', title: 'Bytecode', explore: { kind: 'bytecode', fold: false, examples: ['basics', 'forward', 'booleans', 'count'] }, exercise: 'compileCode', body: `
<p>The first compiler pass turns the tree into <b>bytecode</b>: a flat list of simple instructions for a <i>virtual machine</i>. Each instruction says exactly what to do, with every depth rule already decided:</p>
<table class="tbl">
<tr><th>op</th><th>does</th></tr>
<tr><td><code>['push', w]</code></td><td>push the word <code>w</code> (this includes inert <code>@ $ -&gt;</code>)</td></tr>
<tr><td><code>['list', code]</code></td><td>run <code>code</code> in a new frame one level deeper, push the list it builds</td></tr>
<tr><td><code>['def']</code></td><td>pop a list and define it</td></tr>
<tr><td><code>['call', '@' or '/@']</code></td><td>pop a value and call it</td></tr>
<tr><td><code>['error', msg]</code></td><td>stop with an error (a live <code>-&gt;</code>)</td></tr>
</table>
<p>The machine (<code>runVM</code>) doesn't use JavaScript recursion: it keeps its own stack of frames, one per list being built, and inside each frame a stack of code segments. When a call returns outputs, the VM compiles them <b>at the current depth</b> and runs that segment before resuming the rest. So the compiler runs at run time too; the explorer counts how often.</p>
<p>Results are identical to the interpreter's. On its own, bytecode is no faster here, and often a little slower: the interpreter's depth checks were already cheap, and the VM now compiles every call's outputs before running them. That's a common first result. Bytecode's value is that it gives the next two optimisations a simple, explicit form to work on.</p>` },

{ id: 'codegen', part: 'Compiler', title: 'Definitions to JavaScript', explore: { kind: 'codegen', examples: ['booleans', 'count', 'typical', 'eater'] }, exercise: 'compileDefinition', body: `
<p>Now compile each definition into a real JavaScript function, using <code>new Function</code> to turn generated source text into code. This is <b>code generation</b>, and here it pays off: the generated function has no binding map, no clause loop and no template walk.</p>
<ul class="rules">
<li><b>Fast path, slow path.</b> Nearly every call has all its inputs, so generate code for exactly that case and hand anything else to the interpreter (<code>slow(args)</code>). Specialising the common case and falling back for the rest is how most real compilers stay simple.</li>
<li><b>Conditions become tests.</b> A literal condition compares with <code>===</code> (a list never equals a word), a parameter-name condition with <code>eq</code>, and a parameter in its own position is always true, so it's dropped.</li>
<li><b>Dead clauses.</b> Clauses after a catch-all can never run, so no code is generated for them.</li>
<li><b>Templates become array literals</b> with parameters as variables; lists in an output that contain no parameter are built once and shared (<code>K[0]</code>).</li>
</ul>
<p>Functions are compiled the moment <code>$</code> runs, so redefining a function simply compiles it again. Open the generated code on the right and compare it with the definitions.</p>` },

{ id: 'consts', part: 'Compiler', title: 'Constant lists', explore: { kind: 'bytecode', fold: true, examples: ['multiply', 'forward', 'basics'] }, exercise: 'isInert', body: `
<p>Profile tally multiplication and almost all the steps are spent re-reading lists of <code>i</code>s. Every time a list is pushed, the machine evaluates its contents again, one level deeper, even though nothing in it can run.</p>
<p>When can we <b>prove</b> that evaluating a list gives back an equal list? Look at the depth rules: below depth 1 nothing is live at all, and at depth 1 the only live item is a <code>/@</code> sitting directly in the list. Its sublists are at depth 2, so they're inert whatever they contain. That makes the test one scan of one list, not the whole tree.</p>
<p>So the compiler can replace <code>['list', …]</code> with <code>['const', list]</code> and push the same list without evaluating it. That's <b>constant folding</b>. Because lists never change, the answer for a given list can also be cached, so a list passed around a loop is only checked once.</p>
<p>Turn folding on and off in the explorer and compare the step counts. This is the most important optimisation in the course, and it only works because of the immutability noted in step 6.</p>` },

{ id: 'measure', part: 'Compiler', title: 'Measure and verify', explore: { kind: 'bench', examples: ['count', 'multiply', 'booleans', 'eater'] }, exercise: null, body: `
<p>Two questions decide whether a compiler is any good: is it <b>correct</b>, and is it <b>faster</b>?</p>
<p><b>Correct</b> means it gives the same results as the interpreter on every program. The usual way to check is <b>differential testing</b>: run many programs through both and compare. The bench does that for each program you run, and this site's reference implementation was checked the same way against the original Python interpreter on thousands of randomly generated programs.</p>
<p><b>Faster</b> needs honest measurement: run each engine many times, take the time per run, and use the same input. The bench runs four engines:</p>
<table class="tbl">
<tr><td>interpreter</td><td>the tree-walking <code>evaluate</code> from Part 1</td></tr>
<tr><td>bytecode</td><td>compiled to bytecode, definitions still interpreted</td></tr>
<tr><td>compiled</td><td>plus definitions compiled to JavaScript</td></tr>
<tr><td>optimised</td><td>plus constant lists folded</td></tr>
</table>
<p>Expect compiled definitions to help call-heavy programs like <i>Count to 999</i>, and folding to help data-heavy ones like <i>tally multiplication</i>. Neither helps everywhere: find out where the time goes before optimising (that's why step 8 came first).</p>` },

{ id: 'below', part: 'Native', title: 'Below the VM', explore: { kind: 'wasm', examples: ['booleans', 'basics', 'count'] }, exercise: 'leb128', body: `
<p>The bytecode VM from step 9 is itself an interpreter: a loop that fetches an instruction, works out which one it is, and does it. Every instruction pays for that loop. Compiling definitions to JavaScript removed some of it, but JavaScript is still a high-level language running on someone else's machinery. Part 3 goes a layer lower and removes the VM entirely.</p>
<p>The target is <b>WebAssembly</b>, a real instruction set with a compact binary format. The browser checks the bytes, compiles them to the processor's own machine code (x86-64 or ARM), and runs that. No interpreter of ours is left: the bytes this compiler writes <i>are</i> the program.</p>
<p>Why not x86 machine code directly? A web page isn't allowed to run raw machine code, and WebAssembly is the lowest level a page can reach. It also keeps the course portable and safe. Every idea here (binary encoding, memory layout, calling conventions, a runtime system) carries over to native code. For the next layer down, sonus's <a href="https://github.com/sonusario/scratch_dump/tree/main/rust_handwritten_signed_exe" target="_blank" rel="noopener">hand-written Windows executable</a> tutorial types the machine-code bytes of a program by hand.</p>
<p>A module starts with the 4 bytes <code>\\0asm</code> and a version number, followed by <b>sections</b>. Each section is an id byte, a size, and the contents: types, imports, functions, a table, memory, globals, exports, elements, code and data. The explorer colours every byte by the section it belongs to.</p>
<p>Almost every number in the format is written as <b>LEB128</b>, a variable-length encoding: 7 bits per byte, low bits first, with the top bit meaning “more bytes follow”. Small numbers, which are the common case, take one byte. Signed numbers (such as <code>i32.const -1</code>) use a variant that keeps the sign. Your first job is to write the encoder that the rest of the compiler leans on.</p>` },

{ id: 'values', part: 'Native', title: 'Values in memory', explore: { kind: 'memory', examples: ['stackTools', 'basics', 'multiply'] }, exercise: 'encodeValue', body: `
<p>WebAssembly knows only numbers (32- and 64-bit integers and floats) and one flat array of bytes, its <b>linear memory</b>. There are no strings, no arrays, no objects and no garbage collector. So before generating any code, the compiler has to decide how a Ratify value looks in memory. This choice is the <b>value representation</b>.</p>
<ul class="rules">
<li>Every value fits in one 32-bit number.</li>
<li>A <b>word</b> gets a small id at compile time (Ratify never creates new words while running, so the table of words is fixed). Its value is <code>id × 2 + 1</code>, which is always odd.</li>
<li>A <b>list</b> is a block in memory, <code>[length, item, item, …]</code>, and its value is the block's address. Addresses are multiples of 4, so they're always even.</li>
</ul>
<p>The lowest bit is a <b>tag</b>: one bit-test tells a word from a list. Comparing two words is a single <code>i32.eq</code>; only lists need the deep <code>$equal</code>. Lisp and OCaml systems tag their values the same way.</p>
<p>Memory is laid out in regions: a dispatch table (which function each word calls), the Ratify <b>value stack</b> with a pointer <code>sp</code>, the <b>data segment</b> where the compiler places the constant lists from step 11 before the program starts, and the <b>heap</b> for lists built at run time. The heap is a <b>bump allocator</b>: <code>hp</code> only ever moves forward and nothing is freed. That's fine for a lesson; a long-running system would add a garbage collector here.</p>
<p>A list being built is a <b>frame</b> on the value stack: <code>fp</code> marks where it starts. When the list closes, the items from <code>fp</code> to <code>sp</code> move into a new heap block and its address is pushed. The explorer runs a program natively and shows the raw memory with each number decoded.</p>` },

{ id: 'instructions', part: 'Native', title: 'Compiling to instructions', explore: { kind: 'wat', examples: ['booleans', 'count', 'typical', 'forward'] }, exercise: 'compileMatch', body: `
<p>Now every piece of Ratify becomes WebAssembly instructions. WebAssembly is itself a stack machine, but its stack holds typed numbers for the instructions of a single function, and it's checked and compiled before anything runs. Ratify's own stack lives in memory and is reached through <code>sp</code>.</p>
<table class="tbl">
<tr><th>Ratify</th><th>becomes</th></tr>
<tr><td>a word</td><td><code>i32.const &lt;value&gt;</code>, <code>call $push</code></td></tr>
<tr><td>a constant list</td><td>its address in the data segment, pushed</td></tr>
<tr><td>a list with live parts</td><td>save <code>fp</code>, code for its items one level deeper, <code>call $close</code></td></tr>
<tr><td>a live <code>@</code> / <code>/@</code></td><td><code>i32.const &lt;depth&gt;</code>, <code>call $call_value</code></td></tr>
<tr><td><code>(…) $</code> at the top</td><td>a store into the dispatch table</td></tr>
</table>
<p><b>Definitions become functions, two of each.</b> A function can only be called at depth 0 or depth 1, and which specials are live in its outputs depends on the depth, so the compiler makes one copy for each. This is <b>specialisation</b>: deciding at compile time what the interpreter checked every time. Each copy pops up to its number of inputs into locals. If all of them are present, each clause becomes a test followed by its outputs, with parameters read from locals. If some are missing, only a clause without conditions can match (step 5), and its missing parameters are simply left out.</p>
<p><b>Calls are indirect.</b> <code>$call_value</code> looks up the word in the dispatch table and calls whatever function is stored there with <code>call_indirect</code>, or pushes the word back if nothing is. Because <code>$</code> is just a store into that table, calling a function before it's defined and redefining it both behave exactly as in the interpreter.</p>
<p>Your part is the clause test: turn a clause's conditions into instructions that leave 1 or 0. It's the same reasoning as step 10's <code>===</code> and <code>eq</code>, one level lower.</p>` },

{ id: 'native', part: 'Native', title: 'Running natively', explore: { kind: 'native', bench: true, examples: ['count', 'multiply', 'booleans', 'eater', 'stackTools', 'forward'] }, exercise: null, body: `
<p>Compiled code leans on a small <b>runtime system</b>: hand-written WebAssembly functions that every program includes. They handle pushing and popping, allocation, building lists, deep equality, calls through the dispatch table, and one more job that can't be done ahead of time. A list that is <i>spilled</i> with <code>@</code>, or passed in as an input, is only known while the program runs, so <code>$eval_items</code> walks it item by item, much like Part 1's evaluator. Every compiler for a dynamic language ships a runtime like this; the more the compiler can prove, the less the runtime has to do.</p>
<p>Outputs are no longer read back in. Compiled code simply does them, in order, which gives the same result because the interpreter reads outputs next anyway. A Ratify loop therefore becomes native calls nested inside each other. A very long loop can run out of call stack; WebAssembly's tail-call instruction (<code>return_call</code>) is the usual fix.</p>
<p>Native code has no step counter, so the runtime keeps <b>fuel</b>: every call uses one unit, and running out stops the program with an error instead of freezing the page. Errors leave the module through an imported function, <code>fail</code>, which the page turns into a message.</p>
<p>One limit: this compiler handles <i>static</i> Ratify. <code>$</code> must come straight after a literal definition list at the top level. A program that builds a definition at run time would need the whole definition parser inside the runtime, so the compiler says so instead.</p>
<p>The native compiler was checked the same way as everything else, by differential testing. On about 1,500 randomly generated programs it matched the interpreter on every program it accepts. It refused only 6, all of which build definitions at run time. Run the bench on <i>Count to 999</i> and <i>tally multiplication</i>, and compare the native row with Part 2's best engine.</p>` },

{ id: 'next', part: 'Next', title: 'Where next', explore: { kind: 'repl', examples: ['basics', 'booleans', 'lazyNot', 'stackTools', 'eater', 'typical', 'count', 'multiply', 'forward'] }, exercise: null, body: `
<p>You've built a complete interpreter, an optimising compiler to a virtual machine, and a compiler to real WebAssembly for a real language. Some directions from here:</p>
<ul class="rules">
<li><b>Tail calls and a garbage collector.</b> Make Part 3's loops use <code>return_call</code> so they can run forever, and replace the bump allocator with a collector (or use WebAssembly's own GC types).</li>
<li><b>Real machine code.</b> Emit x86-64 or ARM64 for the same design: the value representation and runtime carry over, and the new work is register allocation and an executable file format.</li>
<li><b>Clause indexing.</b> <code>inc</code> tests up to ten clauses one by one. Generate a <code>switch</code> (or an object lookup) on the first input instead.</li>
<li><b>Better errors.</b> Carry token positions from step 1 through the tree so an error can point at the source.</li>
<li><b>Ratify in Ratify.</b> The archive has sonus's “Ratify interpreter in Ratify” (the <code>2Ratify</code> files, in a later dialect). A language that can run its own interpreter is <i>self-hosting</i>.</li>
<li><b>Later Ratify.</b> Sketches after 2020 added <code>#</code> tags, <code>%</code> composition, <code>\\</code> literals, <code>:</code> matches and structure definitions. Each one is a change to the lexer, the evaluator and the compiler you now have.</li>
</ul>
<p>Further reading: Peter Norvig's <a href="https://norvig.com/lispy.html" target="_blank" rel="noopener">(How to Write a (Lisp) Interpreter (in Python))</a>, the starting point for the original Ratify interpreter, and Robert Nystrom's free book <a href="https://craftinginterpreters.com/" target="_blank" rel="noopener">Crafting Interpreters</a>, which goes from a tree-walking interpreter to a bytecode VM the same way this course does.</p>
<p>The REPL on the right has every example from the course.</p>` }
];

const api = { STEPS, EXAMPLES };
root.RatifyLessons = api;
})(typeof self !== 'undefined' ? self : this);
