# Write reference vectors from the real R generator.
#
# Usage: Rscript scripts/gen-vectors.R   (from the repository root)
# Output: test/vectors/r.json (not committed; CI regenerates it on every run)
# "%.17g" round-trips every float64 exactly.
RNGkind("Mersenne-Twister", "Inversion", "Rejection")

seeds <- c(0, 1, 42, 123, 1023, 123456)
n <- 1500
keep <- 40

nums <- function(v) paste0("[", paste(sprintf("%.17g", v), collapse = ", "), "]")
strs <- function(v) paste0("[", paste0("\"", v, "\"", collapse = ", "), "]")
pick <- function(v) sprintf("{\"head\": %s, \"tail\": %s}", nums(head(v, keep)), nums(tail(v, keep)))
block <- function(f) {
  rows <- vapply(seeds, function(s) {
    set.seed(s)
    sprintf("  \"%d\": %s", as.integer(s), pick(f(n)))
  }, "")
  paste0("{\n", paste(rows, collapse = ",\n"), "\n }")
}

# Reference quantiles that exercise all three branches of Wichura's AS 241.
p <- c(1e-300, 1e-20, 1e-10, 1e-5, 0.01, 0.074, 0.075, 0.076, 0.3, 0.5, 0.7, 0.925, 0.99, 0.99999)

set.seed(123)
sample123 <- sprintf("%.3f", 7.4 + 0.35 * rnorm(40))

out <- c(
  "{",
  sprintf(" \"source\": \"%s, %s\",", R.version.string, R.version$platform),
  sprintf(" \"n\": %d,", n),
  sprintf(" \"runif\": %s,", block(runif)),
  sprintf(" \"rnorm\": %s,", block(rnorm)),
  sprintf(" \"qnorm_p\": %s,", nums(p)),
  sprintf(" \"qnorm_x\": %s,", nums(qnorm(p))),
  sprintf(" \"sample_seed123\": %s", strs(sample123)),
  "}"
)
dir.create("test/vectors", recursive = TRUE, showWarnings = FALSE)
writeLines(out, "test/vectors/r.json")
cat(R.version.string, R.version$platform, "\n")
