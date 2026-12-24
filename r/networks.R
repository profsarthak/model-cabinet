# Network structures, shared by every model. Plain base R, no packages.
#
# A network is a list: n people, ties i-j (each once, i < j), and a lookup of every
# person's neighbours: `to` holds them one person after another, `start` and `degree`
# say where each person's stretch begins and how long it is.

as_network <- function(n, i, j) {
  from <- c(i, j)
  degree <- tabulate(from, n)
  list(n = as.integer(n), i = as.integer(i), j = as.integer(j),
       to = as.integer(c(j, i)[order(from)]), degree = degree,
       start = cumsum(c(0L, degree))[seq_len(n)], mixed = FALSE)
}

# All neighbours of the people in v, one person after another.
neighbours <- function(net, v) {
  net$to[sequence(net$degree[v], from = net$start[v] + 1L)]
}

# Each pair once, nobody tied to themselves.
simple_ties <- function(n, i, j) {
  lo <- pmin(i, j)
  hi <- pmax(i, j)
  keep <- lo != hi & !duplicated((hi - 1) * n + lo)
  list(i = lo[keep], j = hi[keep])
}

# Turn pair numbers 1..n(n-1)/2 into pairs i < j.
pair_from_number <- function(k) {
  j <- ceiling((1 + sqrt(1 + 8 * k)) / 2)
  list(i = as.integer(k - (j - 1) * (j - 2) / 2), j = as.integer(j))
}

# Uniform random graph: any pair is tied with probability z / n (Watts 2002, p. 5768).
net_random <- function(n, z) {
  pairs <- n * (n - 1) / 2
  e <- pair_from_number(sample.int(pairs, stats::rbinom(1, pairs, min(1, z / n))))
  as_network(n, e$i, e$j)
}

# Ring lattice: everyone tied to the same number of nearest people on each side.
# Ties come in pairs, so the average is the nearest even number to z.
net_lattice <- function(n, z) {
  side <- max(1, round(z / 2))
  i <- rep(seq_len(n), side)
  j <- (i - 1 + rep(seq_len(side), each = n)) %% n + 1
  e <- simple_ties(n, i, j)
  as_network(n, e$i, e$j)
}

# Move the far end of the chosen ties to a random person in `people`.
# Redraws anything that would tie someone to themselves or repeat a tie.
move_ties <- function(n, i, j, pick, people = seq_len(n)) {
  for (try in seq_len(50)) {
    if (!length(pick)) break
    j[pick] <- people[sample.int(length(people), length(pick), replace = TRUE)]
    pair <- (pmax(i, j) - 1) * n + pmin(i, j)
    again <- duplicated(pair) | duplicated(pair, fromLast = TRUE) | i == j
    pick <- pick[again[pick]]
  }
  simple_ties(n, i, j)
}

# Small world (Watts & Strogatz 1998): a ring lattice with a share of ties moved at random.
net_small_world <- function(n, z, moved) {
  ring <- net_lattice(n, z)
  pick <- which(stats::runif(length(ring$i)) < moved)
  e <- move_ties(n, ring$i, ring$j, pick)
  as_network(n, e$i, e$j)
}

# Scale-free (Barabasi & Albert 1999): people arrive one at a time and tie themselves to
# others in proportion to the ties those people already have.
net_scale_free <- function(n, z) {
  m <- max(1L, as.integer(round(z / 2)))
  begin <- pair_from_number(seq_len(m * (m + 1) / 2))     # the first m + 1 all know each other
  arrivals <- n - m - 1L
  total <- length(begin$i) + arrivals * m
  i <- integer(total)
  j <- integer(total)
  ends <- integer(2 * total)                              # everyone listed once per tie
  used <- length(begin$i)
  i[seq_len(used)] <- begin$i
  j[seq_len(used)] <- begin$j
  ends[seq_len(2 * used)] <- c(begin$i, begin$j)
  for (v in seq_len(arrivals) + m + 1L) {
    chosen <- unique(ends[sample.int(2 * used, m, replace = TRUE)])
    while (length(chosen) < m) chosen <- unique(c(chosen, ends[sample.int(2 * used, 1L)]))
    at <- used + seq_len(m)
    i[at] <- chosen
    j[at] <- v
    ends[2 * used + seq_len(2 * m)] <- c(chosen, rep(v, m))
    used <- used + m
  }
  as_network(n, i, j)
}

# Fully mixed: everyone is tied to everyone. The ties are never listed (10,000 people
# would need 50 million), so models treat this case separately.
net_mixed <- function(n) {
  list(n = as.integer(n), i = integer(0), j = integer(0), to = integer(0),
       degree = rep(as.integer(n) - 1L, n), start = integer(n), mixed = TRUE)
}

# A visitor's own list of ties. Names can be anything; people are numbered in order of
# first appearance. Repeats and self-ties are dropped and counted, so the page can say so.
net_from_ties <- function(from, to) {
  from <- trimws(as.character(from))
  to <- trimws(as.character(to))
  ok <- !is.na(from) & !is.na(to) & nzchar(from) & nzchar(to)
  names <- unique(c(rbind(from[ok], to[ok])))
  e <- simple_ties(length(names), match(from[ok], names), match(to[ok], names))
  net <- as_network(length(names), e$i, e$j)
  net$names <- names
  net$dropped <- length(from) - length(e$i)
  net
}

# The same people with some ties taken away or replaced.
with_ties <- function(net, i, j) {
  new <- as_network(net$n, i, j)
  new$names <- net$names
  new
}

make_network <- function(kind, n, z, moved = 0.1) {
  switch(kind,
    random = net_random(n, z),
    lattice = net_lattice(n, z),
    small_world = net_small_world(n, z, moved),
    scale_free = net_scale_free(n, z),
    mixed = net_mixed(n),
    stop("Unknown network: ", kind))
}
