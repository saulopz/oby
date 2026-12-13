PROG     = oby
CXX      ?= g++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra
PREFIX   ?= /usr/local

$(PROG): $(PROG).cpp stb_image.h stb_image_write.h
	$(CXX) $(CXXFLAGS) -o $@ $<

install: $(PROG)
	install -Dm755 $(PROG) $(DESTDIR)$(PREFIX)/bin/$(PROG)

clean:
	rm -f $(PROG)

.PHONY: install clean
