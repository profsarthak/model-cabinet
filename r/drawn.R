# Choosing who to draw when there are too many people to show. Needs r/networks.R.
# Placing them on the screen is the page's job.

# Up to `most` people, spreading outwards from `roots`, who always come first. If that
# runs out of people to reach, the rest are taken from elsewhere in the network.
near <- function(net, roots, most = 300L) {
  roots <- unique(roots)
  if (net$mixed) {
    rest <- setdiff(seq_len(net$n), roots)
    return(c(roots, rest[sample.int(length(rest), min(length(rest), most - length(roots)))]))
  }
  keep <- edge <- roots
  while (length(edge) && length(keep) < most) {
    edge <- setdiff(unique(neighbours(net, edge)), keep)
    keep <- c(keep, edge)
  }
  if (length(keep) < min(most, net$n)) {
    rest <- setdiff(seq_len(net$n), keep)
    keep <- c(keep, rest[sample.int(length(rest), min(length(rest), most - length(keep)))])
  }
  keep[seq_len(min(most, length(keep)))]
}

# Ties between the drawn people, as positions in that list.
ties_between <- function(net, people) {
  i <- match(net$i, people)
  j <- match(net$j, people)
  ok <- !is.na(i) & !is.na(j)
  list(i = i[ok], j = j[ok])
}
