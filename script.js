const DEFAULT_QUERY = 'machado de assis';
const RESULTS_PER_PAGE = 12;

const FALLBACK_COVER =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">
            <rect width="100%" height="100%" fill="#D7CAB9"/>
            <rect x="16" y="16" width="268" height="418" rx="8" fill="none" stroke="#8C3D1F" stroke-width="2" stroke-dasharray="6 6"/>
            <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#8C3D1F" font-family="Georgia, serif" font-size="22">Sem capa</text>
        </svg>`
    );

let currentPage = 1;
let isLoading = false;
let hasMore = true;
let lastScrollPosition = 0;
let activeParams = { q: DEFAULT_QUERY };

// Elemento de carregamento
const loadingEl = document.createElement('div');
loadingEl.className = 'loading';
loadingEl.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Carregando...';
document.body.appendChild(loadingEl);

// Utilitários
function getCoverUrl(doc, size = 'M') {
    if (doc?.cover_i) {
        return `https://covers.openlibrary.org/b/id/${doc.cover_i}-${size}.jpg`;
    }
    if (doc?.isbn?.[0]) {
        return `https://covers.openlibrary.org/b/isbn/${doc.isbn[0]}-${size}.jpg`;
    }
    return FALLBACK_COVER;
}

function escapeHtml(text = '') {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function extractDescription(rawDescription) {
    if (!rawDescription) return '';
    if (typeof rawDescription === 'string') return rawDescription;
    if (typeof rawDescription === 'object' && rawDescription.value) return rawDescription.value;
    return '';
}

// Analisa filtros no formato: autor:..., editora:..., categoria:..., isbn:..., idioma:...
function parseSearchQuery(input) {
    const raw = input.trim();
    if (!raw) {
        return { q: DEFAULT_QUERY };
    }

    const params = {};
    const freeText = [];

    const filterMap = {
        autor: 'author',
        editora: 'publisher',
        categoria: 'subject',
        isbn: 'isbn',
        idioma: 'language'
    };

    const parts = raw.split(/(autor|editora|categoria|isbn|idioma):/i);

    if (parts[0].trim()) {
        freeText.push(parts[0].trim());
    }

    for (let i = 1; i < parts.length; i += 2) {
        const key = parts[i].toLowerCase();
        const value = (parts[i + 1] || '').trim();
        const mappedKey = filterMap[key];

        if (mappedKey && value) {
            params[mappedKey] = value;
        }
    }

    if (freeText.length > 0) {
        params.q = freeText.join(' ');
    }

    // Se nada foi extraído, usa o texto inteiro como busca geral
    if (Object.keys(params).length === 0) {
        params.q = raw;
    }

    return params;
}

// Mensagem de estado (vazio / erro)
function showStatusMessage(message) {
    const results = document.getElementById('results');
    results.innerHTML = `<p style="text-align:center; padding:2rem; color:var(--light-text);">${escapeHtml(message)}</p>`;
}

// Monta a URL de busca da Open Library
function buildSearchUrl(params, page, limit = RESULTS_PER_PAGE) {
    const url = new URL('https://openlibrary.org/search.json');

    Object.entries(params).forEach(([key, value]) => {
        if (value) url.searchParams.set(key, value);
    });

    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', String(limit));
    url.searchParams.set(
        'fields',
        'key,title,author_name,publisher,first_publish_year,number_of_pages_median,language,isbn,subject,cover_i,ratings_average,ratings_count'
    );

    return url.toString();
}

// Função principal de busca
async function searchBooks(shouldReset = true) {
    if (shouldReset) {
        const input = document.getElementById('searchInput').value;
        activeParams = parseSearchQuery(input);
        currentPage = 1;
        hasMore = true;
        document.getElementById('results').innerHTML = '<div class="results-grid"></div>';
    }

    if (isLoading || !hasMore) return;
    isLoading = true;
    loadingEl.style.display = 'block';

    try {
        const url = buildSearchUrl(activeParams, currentPage, RESULTS_PER_PAGE);
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Erro na API: ${response.status}`);
        }

        const data = await response.json();
        const docs = data.docs || [];

        if (shouldReset && docs.length === 0) {
            hasMore = false;
            showStatusMessage('Nenhum livro encontrado para essa busca. Tente outro termo.');
            return;
        }

        const totalFound = data.numFound || 0;
        hasMore = docs.length === RESULTS_PER_PAGE && currentPage * RESULTS_PER_PAGE < totalFound;
        displayResults(docs, !shouldReset);
        currentPage++;
    } catch (error) {
        console.error('Erro:', error);
        if (shouldReset) {
            hasMore = false;
            showStatusMessage('Não foi possível carregar os livros agora. Tente novamente em instantes.');
        }
    } finally {
        isLoading = false;
        loadingEl.style.display = 'none';
    }
}

// Exibir resultados na grid
function displayResults(books, append = false) {
    let grid = document.querySelector('.results-grid');
    if (!grid) {
        document.getElementById('results').innerHTML = '<div class="results-grid"></div>';
        grid = document.querySelector('.results-grid');
    }

    if (!append) grid.innerHTML = '';

    books.forEach((book) => {
        const title = book.title || 'Título desconhecido';

        const card = document.createElement('div');
        card.className = 'book-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Ver detalhes de ${title}`);

        card.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                showFullDetails(book);
            }
        });

        card.innerHTML = `
            <img src="${getCoverUrl(book, 'M')}"
                 class="book-cover"
                 loading="lazy"
                 onerror="this.onerror=null;this.src='${FALLBACK_COVER}'"
                 alt="${escapeHtml(title)}">
            <div class="book-title">${escapeHtml(title)}</div>
        `;

        card.addEventListener('click', () => showFullDetails(book));
        grid.appendChild(card);
    });
}

// Busca a sinopse completa no endpoint da obra (/works/OL...W.json)
async function fetchWorkDescription(workKey, targetEl) {
    if (!workKey) return;

    try {
        const response = await fetch(`https://openlibrary.org${workKey}.json`);
        if (!response.ok) return;

        const data = await response.json();
        const description = extractDescription(data.description);

        if (description && targetEl) {
            targetEl.innerHTML = `<h3>Sinopse</h3><p>${escapeHtml(description)}</p>`;
            targetEl.style.display = 'block';
        }
    } catch (error) {
        console.error('Erro ao carregar sinopse:', error);
    }
}

// Overlay de detalhes
function showFullDetails(book) {
    lastScrollPosition = window.scrollY;
    document.body.style.overflow = 'hidden';

    const title = book.title || 'Título desconhecido';
    const categories = (book.subject || []).slice(0, 6);
    const publishers = (book.publisher || []).slice(0, 3);
    const languages = (book.language || []).map((lang) => lang.toUpperCase());
    const isbns = (book.isbn || []).slice(0, 3);

    const overlay = document.createElement('div');
    overlay.className = 'book-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `Detalhes de ${title}`);

    overlay.innerHTML = `
        <div class="overlay-content">
            <button type="button" class="close-btn">&times; Fechar</button>
            <div class="full-details">
                <img src="${getCoverUrl(book, 'L')}"
                     onerror="this.onerror=null;this.src='${FALLBACK_COVER}'"
                     alt="${escapeHtml(title)}">
                <div class="details">
                    <h2>${escapeHtml(title)}</h2>
                    <div class="metadata">
                        ${book.author_name?.length ? `<p><strong>Autor(es):</strong> ${escapeHtml(book.author_name.join(', '))}</p>` : ''}
                        ${publishers.length ? `<p><strong>Editora:</strong> ${escapeHtml(publishers.join(', '))}</p>` : ''}
                        ${book.first_publish_year ? `<p><strong>Publicação:</strong> ${escapeHtml(String(book.first_publish_year))}</p>` : ''}
                        ${book.number_of_pages_median ? `<p><strong>Páginas:</strong> ${escapeHtml(String(book.number_of_pages_median))}</p>` : ''}
                        ${languages.length ? `<p><strong>Idioma:</strong> ${escapeHtml(languages.join(', '))}</p>` : ''}
                        ${book.ratings_average ? `<p><strong>Avaliação:</strong> ${book.ratings_average.toFixed(1)} ★ (${escapeHtml(String(book.ratings_count || 0))} votos)</p>` : ''}
                        ${isbns.length ? `<p><strong>ISBN:</strong> ${escapeHtml(isbns.join(', '))}</p>` : ''}
                        ${categories.length ? `<p><strong>Categorias:</strong> ${categories.map((c) => `<span>${escapeHtml(c)}</span>`).join('')}</p>` : ''}
                    </div>
                    <div class="description" id="book-description" style="display:none;"></div>
                    <div class="recommendations">
                        <h3>Livros Recomendados</h3>
                        <div class="recommendations-grid"></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    overlay.querySelector('.close-btn').addEventListener('click', closeOverlay);
    overlay.addEventListener('click', (event) => {
        if (event.target === overlay) closeOverlay();
    });

    document.querySelector('.book-overlay')?.remove();
    document.body.appendChild(overlay);
    overlay.style.display = 'block';
    overlay.querySelector('.close-btn').focus();

    fetchWorkDescription(book.key, overlay.querySelector('#book-description'));
    fetchRecommendations(book);
}

// Buscar recomendações (excluindo o próprio livro)
async function fetchRecommendations(book) {
    const recParams = book.subject?.[0]
        ? { subject: book.subject[0] }
        : book.author_name?.[0]
            ? { author: book.author_name[0] }
            : { q: book.title || DEFAULT_QUERY };

    try {
        const url = buildSearchUrl(recParams, 1, 5);
        const response = await fetch(url);
        if (!response.ok) return;

        const data = await response.json();
        const filtered = (data.docs || [])
            .filter((item) => item.key !== book.key)
            .slice(0, 3);

        displayRecommendations(filtered);
    } catch (error) {
        console.error('Erro nas recomendações:', error);
    }
}

// Exibir recomendações
function displayRecommendations(books) {
    const grid = document.querySelector('.recommendations-grid');
    if (!grid) return;

    grid.innerHTML = '';

    if (books.length === 0) {
        grid.innerHTML = '<p style="color:var(--light-text); font-size:0.9rem;">Nenhuma recomendação encontrada.</p>';
        return;
    }

    books.forEach((book) => {
        const title = book.title || 'Título desconhecido';

        const card = document.createElement('div');
        card.className = 'recommendation-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Ver detalhes de ${title}`);

        card.innerHTML = `
            <img src="${getCoverUrl(book, 'M')}"
                 loading="lazy"
                 onerror="this.onerror=null;this.src='${FALLBACK_COVER}'"
                 alt="${escapeHtml(title)}">
            <p>${escapeHtml(title)}</p>
        `;

        card.addEventListener('click', () => showFullDetails(book));
        card.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                showFullDetails(book);
            }
        });

        grid.appendChild(card);
    });
}

// Fechar overlay
function closeOverlay() {
    const overlay = document.querySelector('.book-overlay');
    if (overlay) {
        overlay.remove();
        document.body.style.overflow = 'auto';
        window.scrollTo(0, lastScrollPosition);
    }
}

// Event listeners
window.addEventListener('scroll', () => {
    const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
    if (scrollTop + clientHeight >= scrollHeight - 100 && !isLoading && hasMore) {
        searchBooks(false);
    }
});

document.querySelector('.search-container button').addEventListener('click', () => searchBooks(true));
document.getElementById('searchInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') searchBooks(true);
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.querySelector('.book-overlay')) {
        closeOverlay();
    }
});

// Busca inicial
searchBooks(true);
